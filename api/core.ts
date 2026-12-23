import "dotenv/config";
import { PrismaClient, User } from "@prisma/client";
import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  createParamDecorator,
} from "@nestjs/common";
import type { Request } from "express";
import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { TOTP } from "otpauth";

export const db = new PrismaClient();
export const local = process.env.AUTH_MODE === "local";
export const origin = process.env.APP_ORIGIN!;
export const production = process.env.NODE_ENV === "production";
if (local && !["localhost", "127.0.0.1"].includes(new URL(origin).hostname))
  throw Error("Autenticação local exige origem local.");
if (
  local &&
  !["localhost", "127.0.0.1", "[::1]"].includes(
    new URL(process.env.DATABASE_URL!).hostname,
  )
)
  throw Error("Autenticação local exige banco local.");
if (
  !origin ||
  (production && (!origin.startsWith("https://") || local)) ||
  (!local && process.env.AUTH_MODE !== "supabase")
)
  throw Error("Confira APP_ORIGIN, AUTH_MODE e NODE_ENV.");
if (!local && !process.env.SUPABASE_SERVICE_ROLE_KEY)
  throw Error(
    "Defina SUPABASE_SERVICE_ROLE_KEY apenas no servidor para usar o Supabase Auth. Para testar só o banco, execute npm run remote:db.",
  );
const provider = (key: string) =>
  createClient(process.env.SUPABASE_URL!, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  }).auth;
export const admin = local
  ? null
  : provider(process.env.SUPABASE_SERVICE_ROLE_KEY!).admin;
export const auth = () => provider(process.env.SUPABASE_ANON_KEY!);
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const pass = z.string().min(12).max(128);
export const uuid = z.uuid();
export const token = () => randomBytes(32).toString("base64url");
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const after = (seconds: number) => new Date(Date.now() + seconds * 1000);
export const audit = (
  actorId: string | null,
  action: string,
  target?: string,
) => db.audit.create({ data: { actorId, action, target } });
export const summary = {
  id: true,
  name: true,
  email: true,
  role: true,
  profile: true,
  blocked: true,
  verified: true,
  createdAt: true,
};
export const invalid = () =>
  new BadRequestException(
    "Não foi possível concluir. Confira os dados ou solicite outro convite.",
  );
export async function password(value: string, salt = token()) {
  const derived = (await promisify(scrypt)(value, salt, 64)) as Buffer;
  return salt + "." + derived.toString("hex");
}
export async function authenticate(
  user: User | null,
  secret: string,
  otp?: string,
) {
  const denied = new UnauthorizedException(
    "Confira e-mail, senha e código de acesso. Verifique também a confirmação do e-mail.",
  );
  if (local) {
    const stored = user?.password;
    const calculated = await password(secret, stored?.split(".")[0]);
    if (
      !stored ||
      !timingSafeEqual(Buffer.from(calculated), Buffer.from(stored)) ||
      !user.verified
    )
      throw denied;
    if (user.role === "OWNER") {
      if (!otp) return false;
      if (!user.mfa) throw denied;
      const now = Date.now();
      const delta = new TOTP({ secret: user.mfa }).validate({
        token: otp,
        window: 1,
        timestamp: now,
      });
      if (delta === null) throw denied;
      const step = BigInt(Math.floor(now / 30000) + delta);
      const changed = await db.user.updateMany({
        where: {
          id: user.id,
          mfa: user.mfa,
          OR: [{ lastStep: null }, { lastStep: { lt: step } }],
        },
        data: { lastStep: step },
      });
      if (!changed.count) throw denied;
    }
  } else {
    if (!user) throw denied;
    const client = auth();
    const { data, error } = await client.signInWithPassword({
      email: user.email,
      password: secret,
    });
    if (error || data.user?.id !== user.id || !data.user.email_confirmed_at)
      throw denied;
    try {
      if (user.role === "OWNER") {
        if (!otp) return false;
        const factor = data.user.factors?.find(
          (f) => f.factor_type === "totp" && f.status === "verified",
        );
        if (
          !factor ||
          (
            await client.mfa.challengeAndVerify({
              factorId: factor.id,
              code: otp,
            })
          ).error
        )
          throw denied;
      }
      if (!user.verified)
        await db.user.update({
          where: { id: user.id },
          data: { verified: true },
        });
    } finally {
      await client.signOut({ scope: "local" });
    }
  }
  if (user.blocked) throw denied;
  return true;
}
export async function mail(
  user: Pick<User, "id" | "email">,
  purpose: "verify" | "reset",
) {
  if (local) {
    const code = token();
    const data = {
      userId: user.id,
      purpose,
      hash: hash(code),
      expires: after(1800),
    };
    await db.code.upsert({
      where: { userId_purpose: { userId: user.id, purpose } },
      create: data,
      update: data,
    });
    mkdirSync(".local/mail", { recursive: true });
    writeFileSync(
      ".local/mail/" + user.id + "-" + purpose + ".txt",
      user.email + "\n" + code + "\n",
      { mode: 0o600 },
    );
  } else {
    const result =
      purpose === "verify"
        ? await auth().resend({ type: "signup", email: user.email })
        : await auth().resetPasswordForEmail(user.email);
    if (result.error) throw invalid();
  }
}
type Authorized = Request & { account: User };
export const Account = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest<Authorized>().account,
);
@Injectable()
export class Access implements CanActivate {
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Authorized>();
    const value = req.cookies.mt;
    if (!value) throw new UnauthorizedException();
    const session = await db.session.findUnique({
      where: { hash: hash(value) },
      include: { user: true },
    });
    if (
      !session ||
      session.expires <= new Date() ||
      session.user.blocked ||
      !session.user.verified
    )
      throw new UnauthorizedException();
    req.account = session.user;
    return true;
  }
}
@Injectable()
export class Owner implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    if (ctx.switchToHttp().getRequest<Authorized>().account.role !== "OWNER")
      throw new ForbiddenException();
    return true;
  }
}
