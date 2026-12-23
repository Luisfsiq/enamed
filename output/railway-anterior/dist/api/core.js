"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Owner = exports.Access = exports.Account = exports.invalid = exports.summary = exports.audit = exports.after = exports.hash = exports.token = exports.uuid = exports.pass = exports.email = exports.auth = exports.admin = exports.production = exports.origin = exports.local = exports.db = void 0;
exports.password = password;
exports.authenticate = authenticate;
exports.mail = mail;
require("dotenv/config");
const client_1 = require("@prisma/client");
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const node_util_1 = require("node:util");
const node_fs_1 = require("node:fs");
const supabase_js_1 = require("@supabase/supabase-js");
const zod_1 = require("zod");
const otpauth_1 = require("otpauth");
exports.db = new client_1.PrismaClient();
exports.local = process.env.AUTH_MODE === "local";
exports.origin = process.env.APP_ORIGIN;
exports.production = process.env.NODE_ENV === "production";
if (exports.local && !["localhost", "127.0.0.1"].includes(new URL(exports.origin).hostname))
    throw Error("Autenticação local exige origem local.");
if (exports.local &&
    !["localhost", "127.0.0.1", "[::1]"].includes(new URL(process.env.DATABASE_URL).hostname))
    throw Error("Autenticação local exige banco local.");
if (!exports.origin ||
    (exports.production && (!exports.origin.startsWith("https://") || exports.local)) ||
    (!exports.local && process.env.AUTH_MODE !== "supabase"))
    throw Error("Confira APP_ORIGIN, AUTH_MODE e NODE_ENV.");
if (!exports.local && !process.env.SUPABASE_SERVICE_ROLE_KEY)
    throw Error("Defina SUPABASE_SERVICE_ROLE_KEY apenas no servidor para usar o Supabase Auth. Para testar só o banco, execute npm run remote:db.");
const provider = (key) => (0, supabase_js_1.createClient)(process.env.SUPABASE_URL, key, {
    auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
    },
}).auth;
exports.admin = exports.local
    ? null
    : provider(process.env.SUPABASE_SERVICE_ROLE_KEY).admin;
const auth = () => provider(process.env.SUPABASE_ANON_KEY);
exports.auth = auth;
exports.email = zod_1.z.string().trim().toLowerCase().max(254).pipe(zod_1.z.email());
exports.pass = zod_1.z.string().min(12).max(128);
exports.uuid = zod_1.z.uuid();
const token = () => (0, node_crypto_1.randomBytes)(32).toString("base64url");
exports.token = token;
const hash = (value) => (0, node_crypto_1.createHash)("sha256").update(value).digest("hex");
exports.hash = hash;
const after = (seconds) => new Date(Date.now() + seconds * 1000);
exports.after = after;
const audit = (actorId, action, target) => exports.db.audit.create({ data: { actorId, action, target } });
exports.audit = audit;
exports.summary = {
    id: true,
    name: true,
    email: true,
    role: true,
    profile: true,
    blocked: true,
    verified: true,
    createdAt: true,
};
const invalid = () => new common_1.BadRequestException("Não foi possível concluir. Confira os dados ou solicite outro convite.");
exports.invalid = invalid;
async function password(value, salt = (0, exports.token)()) {
    const derived = (await (0, node_util_1.promisify)(node_crypto_1.scrypt)(value, salt, 64));
    return salt + "." + derived.toString("hex");
}
async function authenticate(user, secret, otp) {
    const denied = new common_1.UnauthorizedException("Confira e-mail, senha e código de acesso. Verifique também a confirmação do e-mail.");
    if (exports.local) {
        const stored = user?.password;
        const calculated = await password(secret, stored?.split(".")[0]);
        if (!stored ||
            !(0, node_crypto_1.timingSafeEqual)(Buffer.from(calculated), Buffer.from(stored)) ||
            !user.verified)
            throw denied;
        if (user.role === "OWNER") {
            if (!otp)
                return false;
            if (!user.mfa)
                throw denied;
            const now = Date.now();
            const delta = new otpauth_1.TOTP({ secret: user.mfa }).validate({
                token: otp,
                window: 1,
                timestamp: now,
            });
            if (delta === null)
                throw denied;
            const step = BigInt(Math.floor(now / 30000) + delta);
            const changed = await exports.db.user.updateMany({
                where: {
                    id: user.id,
                    mfa: user.mfa,
                    OR: [{ lastStep: null }, { lastStep: { lt: step } }],
                },
                data: { lastStep: step },
            });
            if (!changed.count)
                throw denied;
        }
    }
    else {
        if (!user)
            throw denied;
        const client = (0, exports.auth)();
        const { data, error } = await client.signInWithPassword({
            email: user.email,
            password: secret,
        });
        if (error || data.user?.id !== user.id || !data.user.email_confirmed_at)
            throw denied;
        try {
            if (user.role === "OWNER") {
                if (!otp)
                    return false;
                const factor = data.user.factors?.find((f) => f.factor_type === "totp" && f.status === "verified");
                if (!factor ||
                    (await client.mfa.challengeAndVerify({
                        factorId: factor.id,
                        code: otp,
                    })).error)
                    throw denied;
            }
            if (!user.verified)
                await exports.db.user.update({
                    where: { id: user.id },
                    data: { verified: true },
                });
        }
        finally {
            await client.signOut({ scope: "local" });
        }
    }
    if (user.blocked)
        throw denied;
    return true;
}
async function mail(user, purpose) {
    if (exports.local) {
        const code = (0, exports.token)();
        const data = {
            userId: user.id,
            purpose,
            hash: (0, exports.hash)(code),
            expires: (0, exports.after)(1800),
        };
        await exports.db.code.upsert({
            where: { userId_purpose: { userId: user.id, purpose } },
            create: data,
            update: data,
        });
        (0, node_fs_1.mkdirSync)(".local/mail", { recursive: true });
        (0, node_fs_1.writeFileSync)(".local/mail/" + user.id + "-" + purpose + ".txt", user.email + "\n" + code + "\n", { mode: 0o600 });
    }
    else {
        const result = purpose === "verify"
            ? await (0, exports.auth)().resend({ type: "signup", email: user.email })
            : await (0, exports.auth)().resetPasswordForEmail(user.email);
        if (result.error)
            throw (0, exports.invalid)();
    }
}
exports.Account = (0, common_1.createParamDecorator)((_, ctx) => ctx.switchToHttp().getRequest().account);
let Access = class Access {
    async canActivate(ctx) {
        const req = ctx.switchToHttp().getRequest();
        const value = req.cookies.mt;
        if (!value)
            throw new common_1.UnauthorizedException();
        const session = await exports.db.session.findUnique({
            where: { hash: (0, exports.hash)(value) },
            include: { user: true },
        });
        if (!session ||
            session.expires <= new Date() ||
            session.user.blocked ||
            !session.user.verified)
            throw new common_1.UnauthorizedException();
        req.account = session.user;
        return true;
    }
};
exports.Access = Access;
exports.Access = Access = __decorate([
    (0, common_1.Injectable)()
], Access);
let Owner = class Owner {
    canActivate(ctx) {
        if (ctx.switchToHttp().getRequest().account.role !== "OWNER")
            throw new common_1.ForbiddenException();
        return true;
    }
};
exports.Owner = Owner;
exports.Owner = Owner = __decorate([
    (0, common_1.Injectable)()
], Owner);
