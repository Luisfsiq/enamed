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
const scheduling_1 = require("./scheduling");
const eligible = {
    status: { in: ["DEMO", "PUBLISHED"] },
    keyStatus: "VALID",
    correct: { not: null },
};
const profile = zod_1.z.object({
    batch: zod_1.z.number().int().min(1).max(50).default(10),
    semester: zod_1.z.string().min(1).max(40),
    goal: zod_1.z.string().trim().min(2).max(120),
    hours: zod_1.z.number().int().min(1).max(40),
    days: zod_1.z.array(zod_1.z.number().int().min(0).max(6)).min(1).max(7),
});
const filter = zod_1.z.object({
    area: zod_1.z.enum(learning_1.areas).optional(),
    search: zod_1.z.string().trim().max(80).optional(),
    status: zod_1.z.enum(["all", "new", "wrong", "answered", "due"]).default("all"),
    questionId: core_1.uuid.optional(),
    catalog: zod_1.z.enum(["all", "clinical", "inep", "demo"]).default("all"),
});
const options = filter.extend({
    mode: zod_1.z.enum(["study", "blind", "mock", "review"]),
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
                ...(run.finishedAt ||
                    ((run.mode === "study" || run.mode === "review") && a.selected !== null)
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
    const answered = run.answers.filter((a) => a.selected !== null && eligible.status.in.includes(a.question.status));
    if (!answered.length)
        return run;
    const prior = new Map((await tx.review.findMany({
        where: {
            userId,
            questionId: { in: answered.map((a) => a.questionId) },
        },
    })).map((r) => [r.questionId, r]));
    const rows = answered.map((a) => {
        const state = (0, scheduling_1.nextQuestion)(prior.get(a.questionId), a.selected === a.question.correct, run.mode === "mock" || run.mode === "blind" ? null : a.confidence, a.flagged, run.startedAt, date);
        a.nextDue = state.due;
        a.wasDue = state.wasDue;
        return { ...state, questionId: a.questionId };
    });
    // One database round trip for the whole batch, even on a 100-question mock.
    await tx.$executeRaw `
    WITH batch AS (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
      AS r("questionId" uuid, due timestamp, "interval" int, ease double precision,
           repetitions int, mistakes int, resolved boolean, "wasDue" boolean)
    ), scheduled AS (
      INSERT INTO "Review" ("userId","questionId",due,"interval",ease,repetitions,mistakes,resolved)
      SELECT ${userId}::uuid,"questionId",due,"interval",ease,repetitions,mistakes,resolved FROM batch
      ON CONFLICT ("userId","questionId") DO UPDATE SET
        due=excluded.due,"interval"=excluded."interval",ease=excluded.ease,
        repetitions=excluded.repetitions,mistakes=excluded.mistakes,resolved=excluded.resolved
    )
    UPDATE "Answer" a SET "nextDue"=b.due,"wasDue"=b."wasDue"
    FROM batch b WHERE a."attemptId"=${id}::uuid AND a."questionId"=b."questionId"`;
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
        reviews: f.status === "due"
            ? { some: { userId, due: { lte: new Date() } } }
            : f.status === "wrong"
                ? { some: { userId, resolved: false } }
                : undefined,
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
                where: {
                    userId: u.id,
                    question: eligible,
                    OR: [{ resolved: false }, { due: { lte: new Date() } }],
                },
                select: { question: { select: { area: true } } },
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
        const date = (0, learning_1.today)();
        const midnight = new Date(date + "T00:00:00-03:00");
        const [tasks, runs, reviews, editions, cards, cardDone, fresh] = await Promise.all([
            core_1.db.task.findMany({ where: { userId }, orderBy: { date: "asc" } }),
            core_1.db.attempt.findMany({
                where: { userId },
                select: {
                    id: true,
                    startedAt: true,
                    finishedAt: true,
                    mode: true,
                    answers: {
                        select: {
                            selected: true,
                            wasDue: true,
                            question: { select: { correct: true, area: true } },
                        },
                    },
                },
                orderBy: { startedAt: "desc" },
            }),
            core_1.db.review.findMany({
                where: { userId, question: eligible },
                orderBy: { due: "asc" },
                include: { question: { select: { area: true, topic: true } } },
            }),
            core_1.db.examEdition.findMany({ orderBy: { year: "desc" } }),
            core_1.db.flashcard.findMany({
                where: { userId, suspended: false },
                select: { id: true, deck: true, front: true, due: true },
                orderBy: { due: "asc" },
            }),
            core_1.db.rating.count({
                where: { card: { userId }, createdAt: { gte: midnight } },
            }),
            core_1.db.question.count({
                where: criteria(userId, { catalog: "all", status: "new" }),
            }),
        ]);
        const answers = runs.filter((r) => r.finishedAt).flatMap((r) => r.answers);
        return {
            tasks,
            today: date,
            serverTime: new Date(),
            cards,
            cardDone,
            fresh,
            questionDone: runs
                .filter((r) => r.finishedAt && r.finishedAt >= midnight)
                .flatMap((r) => r.answers)
                .filter((a) => a.wasDue).length,
            reviewed: (0, learning_1.score)(answers.filter((a) => a.wasDue)),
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
            const review = f.mode === "review" || f.status === "due";
            const where = criteria(u.id, review ? { ...f, status: "due" } : f);
            const pool = review
                ? (await tx.review.findMany({
                    where: {
                        userId: u.id,
                        due: { lte: new Date() },
                        question: where,
                    },
                    select: { questionId: true },
                    orderBy: [{ due: "asc" }, { questionId: "asc" }],
                    take: f.size,
                })).map((x) => ({ id: x.questionId }))
                : await tx.question.findMany({ where, select: { id: true } });
            if (!pool.length || (!review && pool.length < f.size))
                throw new common_1.ConflictException(review
                    ? "A fila mudou. Atualize a agenda."
                    : "Reduza a quantidade ou ajuste os filtros.");
            const answers = Array.from({ length: Math.min(pool.length, f.size) }, (_, position) => ({
                position,
                questionId: review
                    ? pool[position].id
                    : pool.splice((0, node_crypto_1.randomInt)(pool.length), 1)[0].id,
            }));
            return tx.attempt.create({
                data: {
                    userId: u.id,
                    mode: f.mode,
                    startedAt: new Date(),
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
                ((r.mode === "study" || r.mode === "review") &&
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
