"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.bootstrap = bootstrap;
require("reflect-metadata");
const library_1 = require("./library");
const tutor_1 = require("./tutor");
const supabase_1 = require("./supabase");
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const express_1 = require("express");
const helmet_1 = __importDefault(require("helmet"));
const express_rate_limit_1 = require("express-rate-limit");
const zod_1 = require("zod");
const node_path_1 = require("node:path");
const node_fs_1 = require("node:fs");
const accounts_1 = require("./accounts");
const study_1 = require("./study");
const core_2 = require("./core");
const preview = require.main === module && process.argv.includes("--preview");
let Errors = class Errors {
    catch(error, host) {
        const status = error instanceof common_1.HttpException
            ? error.getStatus()
            : error instanceof zod_1.ZodError
                ? 400
                : 500;
        const message = status === 500
            ? "Serviço indisponível. Tente novamente."
            : error instanceof common_1.HttpException
                ? error.message
                : "Confira os campos e tente novamente.";
        if (status === 500)
            console.error("Falha interna", error instanceof Error ? error.name : "desconhecida");
        host
            .switchToHttp()
            .getResponse()
            .status(status)
            .json({ message });
    }
};
Errors = __decorate([
    (0, common_1.Catch)()
], Errors);
let App = class App {
};
App = __decorate([
    (0, common_1.Module)({
        controllers: [accounts_1.Accounts, accounts_1.Administration, study_1.Study, library_1.Library, library_1.Editorial, tutor_1.Tutor],
    })
], App);
async function bootstrap() {
    if (!core_2.local)
        await (0, supabase_1.checkProvider)();
    const app = await core_1.NestFactory.create(App, { logger: ["error", "warn"] });
    app.setGlobalPrefix("api");
    app.useGlobalFilters(new Errors());
    app.use((0, helmet_1.default)({
        strictTransportSecurity: core_2.production ? undefined : false,
        contentSecurityPolicy: {
            directives: { upgradeInsecureRequests: core_2.production ? [] : null },
        },
    }), (0, cookie_parser_1.default)());
    app.use("/api", (req, res, next) => {
        res.setHeader("Cache-Control", "no-store");
        if (req.method !== "GET" &&
            (req.get("Origin") !== core_2.origin || !req.is("application/json")))
            return res.status(403).json({ message: "Origem ou formato inválido." });
        next();
    });
    app.use("/api/auth", (0, express_rate_limit_1.rateLimit)({
        windowMs: 600000,
        limit: 40,
        skip: (req) => req.method === "GET",
        message: { message: "Muitas tentativas. Aguarde 10 minutos." },
    }));
    app.use("/api/study/tutor", (0, express_rate_limit_1.rateLimit)({
        windowMs: 600000,
        limit: 15,
        skip: (req) => req.method === "GET",
        message: { message: "Aguarde 10 minutos para retomar as consultas." },
    }));
    const root = (0, node_path_1.resolve)("dist/web/browser");
    if ((0, node_fs_1.existsSync)(root)) {
        app.use((0, express_1.static)(root, { index: false }));
        app.use((req, res, next) => req.method === "GET" &&
            !req.path.startsWith("/api") &&
            req.accepts("html")
            ? res.sendFile((0, node_path_1.resolve)(root, "index.html"))
            : next());
    }
    await app.listen(Number(process.env.PORT || 3100), core_2.local || preview ? "127.0.0.1" : "0.0.0.0");
    const timer = setInterval(() => (0, study_1.expire)().catch(() => console.error("Falha ao encerrar simulados")), 30000);
    timer.unref();
    console.log("MedTrilha disponível · " + core_2.origin);
    return app;
}
if (require.main === module) {
    if (preview)
        process.env.PORT = new URL(core_2.origin).port;
    void bootstrap();
}
