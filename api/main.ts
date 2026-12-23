import "reflect-metadata";
import { Library, Editorial } from "./library";
import { Tutor } from "./tutor";
import { checkProvider } from "./supabase";
import {
  Module,
  Catch,
  ExceptionFilter,
  ArgumentsHost,
  HttpException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import { Request, Response, NextFunction, static as serve } from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { ZodError } from "zod";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { Accounts, Administration } from "./accounts";
import { Study, expire } from "./study";
import { origin, local, production } from "./core";
const preview = require.main === module && process.argv.includes("--preview");
@Catch()
class Errors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const status =
      error instanceof HttpException
        ? error.getStatus()
        : error instanceof ZodError
          ? 400
          : 500;
    const message =
      status === 500
        ? "Serviço indisponível. Tente novamente."
        : error instanceof HttpException
          ? error.message
          : "Confira os campos e tente novamente.";
    if (status === 500)
      console.error(
        "Falha interna",
        error instanceof Error ? error.name : "desconhecida",
      );
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .json({ message });
  }
}
@Module({
  controllers: [Accounts, Administration, Study, Library, Editorial, Tutor],
})
class App {}
export async function bootstrap() {
  if (!local) await checkProvider();
  const app = await NestFactory.create(App, { logger: ["error", "warn"] });
  app.setGlobalPrefix("api");
  app.useGlobalFilters(new Errors());
  app.use(
    helmet({
      strictTransportSecurity: production ? undefined : false,
      contentSecurityPolicy: {
        directives: { upgradeInsecureRequests: production ? [] : null },
      },
    }),
    cookieParser(),
  );
  app.use("/api", (req: Request, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    if (
      req.method !== "GET" &&
      (req.get("Origin") !== origin || !req.is("application/json"))
    )
      return res.status(403).json({ message: "Origem ou formato inválido." });
    next();
  });
  app.use(
    "/api/auth",
    rateLimit({
      windowMs: 600000,
      limit: 40,
      skip: (req) => req.method === "GET",
      message: { message: "Muitas tentativas. Aguarde 10 minutos." },
    }),
  );
  app.use(
    "/api/study/tutor",
    rateLimit({
      windowMs: 600000,
      limit: 15,
      skip: (req) => req.method === "GET",
      message: { message: "Aguarde 10 minutos para retomar as consultas." },
    }),
  );
  const root = resolve("dist/web/browser");
  if (existsSync(root)) {
    app.use(serve(root, { index: false }));
    app.use((req: Request, res: Response, next: NextFunction) =>
      req.method === "GET" &&
      !req.path.startsWith("/api") &&
      req.accepts("html")
        ? res.sendFile(resolve(root, "index.html"))
        : next(),
    );
  }
  await app.listen(
    Number(process.env.PORT || 3100),
    local || preview ? "127.0.0.1" : "0.0.0.0",
  );
  const timer = setInterval(
    () => expire().catch(() => console.error("Falha ao encerrar simulados")),
    30000,
  );
  timer.unref();
  console.log("MedTrilha disponível · " + origin);
  return app;
}
if (require.main === module) {
  if (preview) process.env.PORT = new URL(origin).port;
  void bootstrap();
}
