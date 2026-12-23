"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Administration = exports.Accounts = void 0;
exports.complete = complete;
const common_1 = require("@nestjs/common");
const zod_1 = require("zod");
const learning_1 = require("./learning");
const core_1 = require("./core");
const credentials = zod_1.z.object({ email: core_1.email, password: core_1.pass });
const register = credentials
    .extend({
    name: zod_1.z.string().trim().min(2).max(90),
    token: zod_1.z.string().trim().length(43),
    terms: zod_1.z.literal(true),
})
    .strict();
async function reserve(tx, data) {
    const digest = (0, core_1.hash)(data.token);
    const { count } = await tx.invitation.updateMany({
        where: {
            hash: digest,
            status: "AVAILABLE",
            expiresAt: { gt: new Date() },
            OR: [{ email: null }, { email: data.email }],
        },
        data: { status: "RESERVED", reservedAt: new Date() },
    });
    if (!count)
        throw (0, core_1.invalid)();
    const invitation = await tx.invitation.findUniqueOrThrow({
        where: { hash: digest },
    });
    return tx.redemption.create({
        data: {
            invitationId: invitation.id,
            name: data.name,
            email: data.email,
            phase: "RESERVED",
        },
    });
}
async function complete(tx, id, providerId, encoded) {
    const r = await tx.redemption.findUniqueOrThrow({ where: { id } });
    if (r.phase === "DONE")
        return tx.user.findUniqueOrThrow({ where: { id: r.providerId } });
    const user = await tx.user.create({
        data: {
            id: providerId,
            name: r.name,
            email: r.email,
            role: "STUDENT",
            password: encoded,
            consentAt: r.createdAt,
        },
    });
    await tx.invitation.update({
        where: { id: r.invitationId, status: "RESERVED" },
        data: { status: "REDEEMED", studentId: user.id, redeemedAt: new Date() },
    });
    await tx.redemption.update({
        where: { id },
        data: { phase: "DONE", providerId: user.id },
    });
    await tx.audit.create({
        data: {
            actorId: user.id,
            action: "Convite utilizado",
            target: r.invitationId,
        },
    });
    return user;
}
async function signup(data) {
    if (core_1.local) {
        const encoded = await (0, core_1.password)(data.password);
        return core_1.db.$transaction(async (tx) => complete(tx, (await reserve(tx, data)).id, undefined, encoded));
    }
    const reservation = await core_1.db.$transaction((tx) => reserve(tx, data));
    const result = await core_1.admin.createUser({
        email: data.email,
        password: data.password,
        email_confirm: false,
        app_metadata: { redemption: reservation.id },
    });
    if (!result.data.user)
        throw (0, core_1.invalid)();
    const id = result.data.user.id;
    return core_1.db.$transaction((tx) => complete(tx, reservation.id, id));
}
let Accounts = class Accounts {
    async register(body) {
        let user;
        try {
            user = await signup(register.parse(body));
        }
        catch {
            await (0, core_1.audit)(null, "Cadastro recusado ou pendente");
            throw (0, core_1.invalid)();
        }
        try {
            await (0, core_1.mail)(user, "verify");
        }
        catch {
            throw new common_1.ConflictException("Conta criada. Solicite um novo código de confirmação.");
        }
        return { local: core_1.local };
    }
    async login(body, res) {
        const data = credentials
            .extend({
            otp: zod_1.z
                .string()
                .regex(/^\d{6}$/)
                .optional(),
        })
            .parse(body);
        const user = await core_1.db.user.findUnique({ where: { email: data.email } });
        if (!(await (0, core_1.authenticate)(user, data.password, data.otp)))
            return { mfa: true };
        const raw = (0, core_1.token)();
        const expires = (0, core_1.after)(user.role === "OWNER" ? 3600 : 28800);
        await core_1.db.$transaction(async (tx) => {
            const [account] = await tx.$queryRaw `SELECT blocked,password,mfa FROM "User" WHERE id=${user.id}::uuid FOR UPDATE`;
            if (account.blocked ||
                account.password !== user.password ||
                account.mfa !== user.mfa)
                throw (0, core_1.invalid)();
            await tx.session.create({
                data: { hash: (0, core_1.hash)(raw), userId: user.id, expires },
            });
        });
        res.cookie("mt", raw, {
            httpOnly: true,
            sameSite: "strict",
            secure: core_1.production,
            path: "/api",
            expires,
        });
        return { mfa: false };
    }
    me(u) {
        return core_1.db.user.findUnique({ where: { id: u.id }, select: core_1.summary });
    }
    async logout(req, res) {
        await core_1.db.session.deleteMany({
            where: { hash: (0, core_1.hash)(req.cookies.mt || "") },
        });
        res.clearCookie("mt", { path: "/api" });
        return { ok: true };
    }
    async request(body) {
        const data = zod_1.z
            .object({ email: core_1.email, purpose: zod_1.z.enum(["verify", "reset"]) })
            .parse(body);
        const u = await core_1.db.user.findUnique({ where: { email: data.email } });
        if (u && !u.blocked && (data.purpose === "reset" || !u.verified))
            await (0, core_1.mail)(u, data.purpose).catch(() => undefined);
        return { local: core_1.local };
    }
    async confirm(body) {
        const data = zod_1.z
            .object({
            email: core_1.email,
            purpose: zod_1.z.enum(["verify", "reset"]),
            code: zod_1.z.string().trim().min(6).max(64),
            password: core_1.pass.optional(),
        })
            .parse(body);
        const reset = data.purpose === "reset";
        const u = await core_1.db.user.findUnique({ where: { email: data.email } });
        if (!u || u.blocked || (reset && !data.password))
            throw (0, core_1.invalid)();
        if (!core_1.local) {
            const client = (0, core_1.auth)();
            const result = await client.verifyOtp({
                email: u.email,
                token: data.code,
                type: reset ? "recovery" : "email",
            });
            if (result.error || result.data.user?.id !== u.id)
                throw (0, core_1.invalid)();
            if (reset && (await client.updateUser({ password: data.password })).error)
                throw (0, core_1.invalid)();
            await client.signOut();
        }
        const encoded = core_1.local && reset ? await (0, core_1.password)(data.password) : undefined;
        await core_1.db.$transaction(async (tx) => {
            if (core_1.local) {
                const { count } = await tx.code.deleteMany({
                    where: {
                        userId: u.id,
                        hash: (0, core_1.hash)(data.code),
                        expires: { gt: new Date() },
                        purpose: data.purpose,
                    },
                });
                if (!count)
                    throw (0, core_1.invalid)();
            }
            await tx.user.update({
                where: { id: u.id },
                data: reset ? { password: encoded } : { verified: true },
            });
            if (reset)
                await tx.session.deleteMany({ where: { userId: u.id } });
        });
        return { ok: true };
    }
};
exports.Accounts = Accounts;
__decorate([
    (0, common_1.Post)("register-with-invitation"),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], Accounts.prototype, "register", null);
__decorate([
    (0, common_1.Post)("login"),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], Accounts.prototype, "login", null);
__decorate([
    (0, common_1.UseGuards)(core_1.Access),
    (0, common_1.Get)("me"),
    __param(0, (0, core_1.Account)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], Accounts.prototype, "me", null);
__decorate([
    (0, common_1.Post)("logout"),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], Accounts.prototype, "logout", null);
__decorate([
    (0, common_1.Post)("request-code"),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], Accounts.prototype, "request", null);
__decorate([
    (0, common_1.Post)("confirm"),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], Accounts.prototype, "confirm", null);
exports.Accounts = Accounts = __decorate([
    (0, common_1.Controller)("auth")
], Accounts);
let Administration = class Administration {
    async invitations() {
        const rows = await core_1.db.invitation.findMany({
            omit: { hash: true },
            include: { student: { select: { email: true } } },
            orderBy: { createdAt: "desc" },
        });
        return rows.map((r) => ({
            ...r,
            status: r.status === "AVAILABLE" && r.expiresAt <= new Date()
                ? "EXPIRED"
                : r.status,
        }));
    }
    async invite(body, u) {
        const data = zod_1.z
            .object({
            email: core_1.email.optional(),
            days: zod_1.z.number().int().min(1).max(90),
            note: zod_1.z.string().trim().max(200).optional(),
        })
            .strict()
            .parse(body);
        const raw = (0, core_1.token)();
        const id = await core_1.db.$transaction(async (tx) => {
            const invite = await tx.invitation.create({
                data: {
                    email: data.email,
                    note: data.note,
                    creatorId: u.id,
                    hash: (0, core_1.hash)(raw),
                    suffix: raw.slice(-5),
                    expiresAt: (0, core_1.after)(data.days * 86400),
                },
            });
            await tx.audit.create({
                data: { actorId: u.id, action: "Convite gerado", target: invite.id },
            });
            return invite.id;
        });
        return { id, token: raw };
    }
    async revoke(id, u) {
        await core_1.db.$transaction(async (tx) => {
            const result = await tx.invitation.updateMany({
                where: {
                    id: core_1.uuid.parse(id),
                    status: "AVAILABLE",
                    expiresAt: { gt: new Date() },
                },
                data: { status: "REVOKED", revokerId: u.id, revokedAt: new Date() },
            });
            if (!result.count)
                throw new common_1.ConflictException("Este convite já não está disponível.");
            await tx.audit.create({
                data: { actorId: u.id, action: "Convite revogado", target: id },
            });
        });
        return { ok: true };
    }
    users() {
        return core_1.db.user.findMany({
            select: core_1.summary,
            orderBy: { createdAt: "desc" },
        });
    }
    async block(id, body, u) {
        const { blocked } = zod_1.z.object({ blocked: zod_1.z.boolean() }).parse(body);
        await core_1.db.$transaction(async (tx) => {
            const result = await tx.user.updateMany({
                where: { id: core_1.uuid.parse(id), role: "STUDENT" },
                data: { blocked },
            });
            if (!result.count)
                throw (0, core_1.invalid)();
            if (blocked)
                await tx.session.deleteMany({ where: { userId: id } });
            await tx.audit.create({
                data: {
                    actorId: u.id,
                    action: blocked ? "Conta bloqueada" : "Conta reativada",
                    target: id,
                },
            });
        });
        return { ok: true };
    }
    logs() {
        return core_1.db.audit.findMany({
            orderBy: { createdAt: "desc" },
            take: 150,
            include: { actor: { select: { name: true } } },
        });
    }
    content() {
        return core_1.db.question.findMany({ orderBy: { createdAt: "desc" } });
    }
    async draft(body, u) {
        const field = zod_1.z.string().trim().min(3).max(3000);
        const data = zod_1.z
            .object({
            area: zod_1.z.enum(learning_1.areas),
            topic: field,
            prompt: field,
            options: zod_1.z.array(field).length(4),
            correct: zod_1.z.number().int().min(0).max(3),
            explanation: field,
            source: zod_1.z.url({ protocol: /^https$/ }),
        })
            .strict()
            .parse(body);
        const q = await core_1.db.question.create({ data });
        await (0, core_1.audit)(u.id, "Rascunho criado", q.id);
        return q;
    }
};
exports.Administration = Administration;
__decorate([
    (0, common_1.Get)("invitations"),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], Administration.prototype, "invitations", null);
__decorate([
    (0, common_1.Post)("invitations"),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, core_1.Account)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], Administration.prototype, "invite", null);
__decorate([
    (0, common_1.Post)("invitations/:id/revoke"),
    __param(0, (0, common_1.Param)("id")),
    __param(1, (0, core_1.Account)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], Administration.prototype, "revoke", null);
__decorate([
    (0, common_1.Get)("users"),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], Administration.prototype, "users", null);
__decorate([
    (0, common_1.Post)("users/:id/status"),
    __param(0, (0, common_1.Param)("id")),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, core_1.Account)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", Promise)
], Administration.prototype, "block", null);
__decorate([
    (0, common_1.Get)("audit"),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], Administration.prototype, "logs", null);
__decorate([
    (0, common_1.Get)("questions"),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], Administration.prototype, "content", null);
__decorate([
    (0, common_1.Post)("questions"),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, core_1.Account)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], Administration.prototype, "draft", null);
exports.Administration = Administration = __decorate([
    (0, common_1.Controller)("admin"),
    (0, common_1.UseGuards)(core_1.Access, core_1.Owner)
], Administration);
