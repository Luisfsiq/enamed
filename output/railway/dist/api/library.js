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
exports.Editorial = exports.Library = exports.visible = void 0;
const common_1 = require("@nestjs/common");
const zod_1 = require("zod");
const core_1 = require("./core");
const catalog_1 = require("./catalog");
const learning_1 = require("./learning");
const scheduling_1 = require("./scheduling");
const cardData = zod_1.z.object({
    front: zod_1.z.string().trim().min(2).max(800),
    back: zod_1.z.string().trim().min(2).max(2400),
    deck: zod_1.z.string().trim().min(1).max(60),
});
const version = zod_1.z.number().int().nonnegative();
const change = zod_1.z.discriminatedUnion("action", [
    cardData.extend({ action: zod_1.z.literal("edit"), revision: version }),
    zod_1.z.object({
        action: zod_1.z.literal("rate"),
        grade: zod_1.z.number().int().min(0).max(3),
        revision: version,
    }),
    zod_1.z.object({
        action: zod_1.z.enum(["pause", "resume", "restart"]),
        revision: version,
    }),
]);
exports.visible = { status: { in: ["PUBLISHED", "DEMO"] } };
let Library = class Library {
    async library(u) {
        const lessons = await core_1.db.lesson.findMany({
            where: exports.visible,
            include: { readings: { where: { userId: u.id } } },
            orderBy: { id: "asc" },
        });
        return {
            lessons: lessons.map(({ readings, ...l }) => ({
                ...l,
                reading: readings[0],
            })),
            references: catalog_1.references.map((r) => ({ ...r, area: learning_1.areas[r.n] })),
        };
    }
    async read(id, body, u) {
        const data = zod_1.z
            .object({
            done: zod_1.z.boolean(),
            favorite: zod_1.z.boolean(),
            note: zod_1.z.string().max(5000),
        })
            .strict()
            .parse(body);
        if (!(await core_1.db.lesson.findFirst({
            where: { id: core_1.uuid.parse(id), ...exports.visible },
        })))
            throw new common_1.NotFoundException();
        const key = { userId: u.id, lessonId: id };
        return core_1.db.reading.upsert({
            where: { userId_lessonId: key },
            create: { ...key, ...data },
            update: data,
        });
    }
    async cards(u) {
        const cards = await core_1.db.flashcard.findMany({
            where: { userId: u.id },
            orderBy: { due: "asc" },
            include: { history: { take: 12, orderBy: { createdAt: "desc" } } },
        });
        return cards.map((card) => ({
            ...card,
            intervals: [0, 1, 2, 3].map((g) => (0, scheduling_1.schedule)(card, g).interval),
        }));
    }
    create(u, body) {
        return core_1.db.flashcard.create({
            data: { userId: u.id, due: new Date(), ...cardData.strict().parse(body) },
        });
    }
    modify(id, body, u) {
        const cmd = change.parse(body);
        return core_1.db.$transaction(async (tx) => {
            const card = await tx.flashcard.findFirst({
                where: { id: core_1.uuid.parse(id), userId: u.id },
            });
            if (!card)
                throw new common_1.NotFoundException();
            if (cmd.action === "rate" && (card.suspended || card.due > new Date()))
                throw new common_1.ConflictException("Este cartão ainda não está disponível.");
            const data = cmd.action === "rate"
                ? (0, scheduling_1.schedule)(card, cmd.grade)
                : cmd.action === "edit"
                    ? cardData.parse(cmd)
                    : cmd.action === "restart"
                        ? {
                            due: new Date(),
                            interval: 0,
                            ease: 2.5,
                            repetitions: 0,
                            suspended: false,
                        }
                        : { suspended: cmd.action === "pause" };
            const changed = await tx.flashcard.updateMany({
                where: { id, userId: u.id, revision: cmd.revision },
                data: { ...data, revision: { increment: 1 } },
            });
            if (!changed.count)
                throw new common_1.ConflictException("Este cartão foi alterado. Atualize a lista.");
            const result = await tx.flashcard.findUniqueOrThrow({ where: { id } });
            if (cmd.action === "rate")
                await tx.rating.create({
                    data: {
                        cardId: id,
                        grade: cmd.grade,
                        interval: result.interval,
                        rule: "sm2-v2",
                        createdAt: new Date(),
                    },
                });
            return result;
        });
    }
};
exports.Library = Library;
__decorate([
    (0, common_1.Get)("library"),
    __param(0, (0, core_1.Account)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], Library.prototype, "library", null);
__decorate([
    (0, common_1.Post)("lessons/:id"),
    __param(0, (0, common_1.Param)("id")),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, core_1.Account)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", Promise)
], Library.prototype, "read", null);
__decorate([
    (0, common_1.Get)("cards"),
    __param(0, (0, core_1.Account)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], Library.prototype, "cards", null);
__decorate([
    (0, common_1.Post)("cards"),
    __param(0, (0, core_1.Account)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], Library.prototype, "create", null);
__decorate([
    (0, common_1.Post)("cards/:id"),
    __param(0, (0, common_1.Param)("id")),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, core_1.Account)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", void 0)
], Library.prototype, "modify", null);
exports.Library = Library = __decorate([
    (0, common_1.Controller)("study"),
    (0, common_1.UseGuards)(core_1.Access)
], Library);
const kind = zod_1.z.enum(["Question", "Lesson"]);
const proof = zod_1.z
    .object({
    reviewer: zod_1.z.string().trim().min(5).max(120),
    credential: zod_1.z.string().trim().min(4).max(80),
    verdict: zod_1.z.string().trim().min(20).max(2000),
    evidence: zod_1.z.url({ protocol: /^https$/ }),
    confirmed: zod_1.z.literal(true),
})
    .strict();
let Editorial = class Editorial {
    async list() {
        const [questions, lessons, reviews] = await Promise.all([
            core_1.db.question.findMany({
                where: { demo: false },
                include: { figure: { select: { questionId: true } } },
                orderBy: [
                    { exam: { sort: "asc", nulls: "first" } },
                    { number1: "asc" },
                    { createdAt: "desc" },
                ],
            }),
            core_1.db.lesson.findMany({ where: { status: { not: "DEMO" } } }),
            core_1.db.editorialReview.findMany(),
        ]);
        const reports = await core_1.db.tutorReply.findMany({
            where: { reported: true },
            select: { id: true, topic: true, answer: true, createdAt: true },
        });
        return { questions, lessons, reviews, reports, areas: learning_1.areas };
    }
    draft(body, u) {
        const field = zod_1.z.string().trim().min(4).max(160);
        const data = zod_1.z
            .object({
            title: field,
            area: zod_1.z.enum(learning_1.areas),
            objective: zod_1.z.string().trim().min(10).max(500),
            body: zod_1.z.string().trim().min(80).max(16000),
            sourceName: field,
            source: zod_1.z.url({ protocol: /^https$/ }),
        })
            .strict()
            .parse(body);
        return core_1.db.$transaction(async (tx) => {
            const l = await tx.lesson.create({ data });
            await tx.audit.create({
                data: { actorId: u.id, action: "Aula criada", target: l.id },
            });
            return l;
        });
    }
    transition(raw, id, body, u) {
        const type = kind.parse(raw);
        const { action, review } = zod_1.z
            .object({
            action: zod_1.z.enum(["review", "publish", "archive"]),
            review: proof.optional(),
        })
            .parse(body);
        const [from, status, label] = {
            review: ["DRAFT", "REVIEWED", "Revisão registrada"],
            publish: ["REVIEWED", "PUBLISHED", "Publicação"],
            archive: ["PUBLISHED", "ARCHIVED", "Arquivamento"],
        }[action];
        return core_1.db.$transaction(async (tx) => {
            const where = { id: core_1.uuid.parse(id), status: from };
            const item = type === "Question"
                ? await tx.question.findFirst({ where })
                : await tx.lesson.findFirst({ where });
            if (!item ||
                ("keyStatus" in item && item.keyStatus !== "VALID") ||
                !learning_1.areas.includes(item.area) ||
                !item.source.startsWith("https://"))
                throw new common_1.ConflictException("Confira a área, a referência e a etapa editorial.");
            if (action === "review") {
                const { reviewer, credential, verdict, evidence } = proof.parse(review);
                await tx.editorialReview.create({
                    data: {
                        kind: type,
                        itemId: id,
                        reviewer,
                        credential,
                        verdict,
                        evidence,
                    },
                });
            }
            const result = type === "Question"
                ? await tx.question.updateMany({ where, data: { status } })
                : await tx.lesson.updateMany({ where, data: { status } });
            if (!result.count)
                throw new common_1.ConflictException("Etapa desatualizada.");
            await tx.audit.create({
                data: { actorId: u.id, action: label, target: id },
            });
            return { status };
        });
    }
};
exports.Editorial = Editorial;
__decorate([
    (0, common_1.Get)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], Editorial.prototype, "list", null);
__decorate([
    (0, common_1.Post)("lessons"),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, core_1.Account)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], Editorial.prototype, "draft", null);
__decorate([
    (0, common_1.Post)(":kind/:id"),
    __param(0, (0, common_1.Param)("kind")),
    __param(1, (0, common_1.Param)("id")),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, core_1.Account)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, Object, Object]),
    __metadata("design:returntype", void 0)
], Editorial.prototype, "transition", null);
exports.Editorial = Editorial = __decorate([
    (0, common_1.Controller)("admin/editorial"),
    (0, common_1.UseGuards)(core_1.Access, core_1.Owner)
], Editorial);
