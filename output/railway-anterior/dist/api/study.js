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
exports.Study = void 0;
exports.expire = expire;
const common_1 = require("@nestjs/common");
const zod_1 = require("zod");
const node_crypto_1 = require("node:crypto");
const core_1 = require("./core");
const learning_1 = require("./learning");
const profile = zod_1.z.object({
    semester: zod_1.z.string().min(1).max(40),
    goal: zod_1.z.string().trim().min(2).max(120),
    hours: zod_1.z.number().int().min(1).max(40),
    days: zod_1.z.array(zod_1.z.number().int().min(0).max(6)).min(1).max(7),
});
const filter = zod_1.z.object({
    area: zod_1.z.enum(learning_1.areas).optional(),
    search: zod_1.z.string().trim().max(80).optional(),
    status: zod_1.z.enum(["all", "new", "wrong", "answered"]).default("all"),
    questionId: core_1.uuid.optional(),
    catalog: zod_1.z.enum(["all", "clinical", "inep", "demo"]).default("all"),
});
const options = filter.extend({
    mode: zod_1.z.enum(["study", "blind", "mock"]),
    size: zod_1.z.number().int().min(1).max(100),
    minutes: zod_1.z.number().int().min(1).max(600).optional(),
});
const details = {
    answers: {
        orderBy: { position: "asc" },
        include: {
            question: {
                include: { figure: { select: { questionId: true } } },
            },
        },
    },
};
function present(run) {
    const { answers, ...meta } = run;
    return {
        ...meta,
        serverTime: new Date(),
        score: run.finishedAt ? (0, learning_1.score)(answers) : null,
        answers: answers.map((a) => {
            const { correct, explanation, source, topic, ...question } = a.question;
            return {
                ...a,
                question,
                ...(run.finishedAt || (run.mode === "study" && a.selected !== null)
                    ? { correct, explanation, source, topic }
                    : {}),
            };
        }),
    };
}
async function locked(tx, userId, id) {
    await tx.$queryRaw `SELECT id FROM "Attempt" WHERE id=${id}::uuid AND "userId"=${userId}::uuid FOR UPDATE`;
    const run = await tx.attempt.findFirst({
        where: { id, userId },
        include: details,
    });
    if (!run)
        throw new common_1.NotFoundException();
    return run;
}
async function finish(tx, run) {
    if (run.finishedAt)
        return run;
    const { id, userId } = run;
    const date = new Date();
    run.finishedAt = run.deadline && run.deadline < date ? run.deadline : date;
    await tx.attempt.update({
        where: { id },
        data: { finishedAt: run.finishedAt },
    });
    for (const a of run.answers) {
        const questionId = a.questionId;
        if (a.selected === null)
            continue;
        if (a.selected === a.question.correct)
            await tx.review.updateMany({
                where: { userId, questionId },
                data: { resolved: true },
            });
        else
            await tx.review.upsert({
                where: { userId_questionId: { userId, questionId } },
                create: { userId, questionId, due: (0, core_1.after)(86400) },
                update: {
                    due: (0, core_1.after)(86400),
                    resolved: false,
                    mistakes: { increment: 1 },
                },
            });
    }
    return run;
}
async function expire(userId) {
    const runs = await core_1.db.attempt.findMany({
        where: { userId, finishedAt: null, deadline: { lte: new Date() } },
        select: { id: true, userId: true },
    });
    for (const r of runs)
        await core_1.db.$transaction(async (tx) => finish(tx, await locked(tx, r.userId, r.id)));
}
function criteria(userId, f) {
    const answered = {
        attempt: { userId, finishedAt: { not: null } },
        selected: { not: null },
    };
    return {
        id: f.questionId,
        keyStatus: "VALID",
        correct: { not: null },
        inepOfficial: f.catalog === "inep"
            ? true
            : f.catalog === "clinical"
                ? false
                : undefined,
        status: f.catalog === "all"
            ? { in: ["PUBLISHED", "DEMO"] }
            : f.catalog === "demo"
                ? "DEMO"
                : "PUBLISHED",
        area: f.area,
        OR: f.search
            ? [
                { prompt: { contains: f.search, mode: "insensitive" } },
                { topic: { contains: f.search, mode: "insensitive" } },
            ]
            : undefined,
        answers: f.status === "new"
            ? { none: answered }
            : f.status === "answered"
                ? { some: answered }
                : undefined,
        reviews: f.status === "wrong" ? { some: { userId, resolved: false } } : undefined,
    };
}
let Study = class Study {
    async figure(u, raw) {
        const image = await core_1.db.questionFigure.findFirst({
            where: {
                questionId: core_1.uuid.parse(raw),
                question: u.role === "OWNER"
                    ? undefined
                    : {
                        answers: { some: { attempt: { userId: u.id } } },
                    },
            },
            select: { jpeg: true },
        });
        if (!image)
            throw new common_1.NotFoundException();
        return new common_1.StreamableFile(image.jpeg, { type: "image/jpeg" });
    }
    async configure(u, body) {
        const data = profile.parse(body);
        const start = (0, learning_1.today)();
        return core_1.db.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT id FROM "User" WHERE id=${u.id}::uuid FOR UPDATE`;
            const reviews = await tx.review.findMany({
                where: { userId: u.id, resolved: false },
                include: { question: true },
                orderBy: { due: "asc" },
            });
            const priority = reviews.map((r) => r.question.area);
            const tasks = (0, learning_1.plan)(start, data.days, data.hours, priority);
            await tx.user.update({ where: { id: u.id }, data: { profile: data } });
            await tx.task.deleteMany({
                where: { userId: u.id, done: false, date: { gte: start } },
            });
            return tx.task.createMany({
                data: tasks.map((t) => ({ ...t, userId: u.id })),
            });
        });
    }
    async task(u, id, body) {
        const action = zod_1.z
            .enum(["done", "undo", "later"])
            .parse(zod_1.z.object({ action: zod_1.z.string() }).parse(body).action);
        const task = await core_1.db.task.findFirst({
            where: { id: core_1.uuid.parse(id), userId: u.id },
        });
        if (!task)
            throw new common_1.NotFoundException();
        return core_1.db.task.update({
            where: { id: task.id },
            data: action === "later"
                ? { date: (0, learning_1.addDays)(task.date, 1) }
                : { done: action === "done" },
        });
    }
    async home(u) {
        await expire(u.id);
        const userId = u.id;
        const [tasks, runs, reviews, editions] = await Promise.all([
            core_1.db.task.findMany({ where: { userId }, orderBy: { date: "asc" } }),
            core_1.db.attempt.findMany({
                where: { userId },
                include: details,
                orderBy: { startedAt: "desc" },
            }),
            core_1.db.review.findMany({
                where: { userId },
                orderBy: { due: "asc" },
                include: { question: { select: { area: true, topic: true } } },
            }),
            core_1.db.examEdition.findMany({ orderBy: { year: "desc" } }),
        ]);
        const answers = runs.filter((r) => r.finishedAt).flatMap((r) => r.answers);
        return {
            tasks,
            today: (0, learning_1.today)(),
            reviews,
            editions,
            score: (0, learning_1.score)(answers),
            areas: learning_1.areas.map((area) => ({
                area,
                ...(0, learning_1.score)(answers.filter((a) => a.question.area === area)),
            })),
            runs: runs.map((r) => ({
                id: r.id,
                mode: r.mode,
                startedAt: r.startedAt,
                finishedAt: r.finishedAt,
                score: r.finishedAt ? (0, learning_1.score)(r.answers) : null,
            })),
        };
    }
    async count(u, body) {
        return {
            count: await core_1.db.question.count({
                where: criteria(u.id, filter.parse(body)),
            }),
        };
    }
    async create(u, body) {
        const f = options.parse(body);
        await expire(u.id);
        return core_1.db.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT id FROM "User" WHERE id=${u.id}::uuid FOR UPDATE`;
            if (await tx.attempt.findFirst({
                where: { userId: u.id, finishedAt: null },
            }))
                throw new common_1.ConflictException("Conclua a sessão em andamento antes de iniciar outra.");
            const pool = await tx.question.findMany({
                where: criteria(u.id, f),
                select: { id: true },
            });
            if (pool.length < f.size)
                throw new common_1.ConflictException("Reduza a quantidade ou ajuste os filtros.");
            const answers = Array.from({ length: f.size }, (_, position) => ({
                position,
                questionId: pool.splice((0, node_crypto_1.randomInt)(pool.length), 1)[0].id,
            }));
            return tx.attempt.create({
                data: {
                    userId: u.id,
                    mode: f.mode,
                    deadline: f.mode === "mock" ? (0, core_1.after)(60 * (f.minutes ?? f.size * 3)) : null,
                    answers: { create: answers },
                },
                select: { id: true },
            });
        });
    }
    async run(u, id) {
        return core_1.db.$transaction(async (tx) => {
            const r = await locked(tx, u.id, core_1.uuid.parse(id));
            return present(r.deadline && r.deadline <= new Date() ? await finish(tx, r) : r);
        });
    }
    async answer(u, id, body) {
        const input = zod_1.z
            .object({
            position: zod_1.z.number().int().min(0),
            selected: zod_1.z.number().int().min(0).max(3).optional(),
            confidence: zod_1.z.enum(["Chute", "Incerto", "Seguro"]).optional(),
            flagged: zod_1.z.boolean().optional(),
        })
            .parse(body);
        return core_1.db.$transaction(async (tx) => {
            const r = await locked(tx, u.id, core_1.uuid.parse(id));
            if (r.finishedAt || (r.deadline && r.deadline <= new Date()))
                return present(await finish(tx, r));
            const answer = r.answers[input.position];
            if (!answer ||
                (r.mode === "study" &&
                    answer.selected !== null &&
                    input.selected !== undefined))
                throw new common_1.ConflictException("Resposta já registrada ou inválida.");
            const data = await tx.answer.update({
                where: {
                    attemptId_position: { attemptId: id, position: input.position },
                },
                data: input,
            });
            Object.assign(answer, data);
            return present(r);
        });
    }
    async close(u, id) {
        return core_1.db.$transaction(async (tx) => present(await finish(tx, await locked(tx, u.id, core_1.uuid.parse(id)))));
    }
};
exports.Study = Study;
__decorate([
    (0, common_1.Get)("questions/:id/figure"),
    __param(0, (0, core_1.Account)()),
    __param(1, (0, common_1.Param)("id")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], Study.prototype, "figure", null);
__decorate([
    (0, common_1.Post)("profile"),
    __param(0, (0, core_1.Account)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], Study.prototype, "configure", null);
__decorate([
    (0, common_1.Post)("tasks/:id"),
    __param(0, (0, core_1.Account)()),
    __param(1, (0, common_1.Param)("id")),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], Study.prototype, "task", null);
__decorate([
    (0, common_1.Get)("home"),
    __param(0, (0, core_1.Account)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], Study.prototype, "home", null);
__decorate([
    (0, common_1.Post)("count"),
    __param(0, (0, core_1.Account)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], Study.prototype, "count", null);
__decorate([
    (0, common_1.Post)("runs"),
    __param(0, (0, core_1.Account)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], Study.prototype, "create", null);
__decorate([
    (0, common_1.Get)("runs/:id"),
    __param(0, (0, core_1.Account)()),
    __param(1, (0, common_1.Param)("id")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], Study.prototype, "run", null);
__decorate([
    (0, common_1.Post)("runs/:id/answer"),
    __param(0, (0, core_1.Account)()),
    __param(1, (0, common_1.Param)("id")),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], Study.prototype, "answer", null);
__decorate([
    (0, common_1.Post)("runs/:id/finish"),
    __param(0, (0, core_1.Account)()),
    __param(1, (0, common_1.Param)("id")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], Study.prototype, "close", null);
exports.Study = Study = __decorate([
    (0, common_1.Controller)("study"),
    (0, common_1.UseGuards)(core_1.Access)
], Study);
