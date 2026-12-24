import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
  Param,
  ConflictException,
} from "@nestjs/common";
import { Prisma, User } from "@prisma/client";
import { Request, Response } from "express";
import { z } from "zod";
import { areas } from "./learning";
import {
  db,
  Access,
  Owner,
  Account,
  admin,
  auth,
  local,
  production,
  summary,
  pass,
  email,
  uuid,
  password,
  mail,
  authenticate,
  hash,
  token,
  audit,
  after,
  invalid,
} from "./core";

const credentials = z.object({ email, password: pass });
const requireConfirmation =
  z
    .enum(["true", "false"])
    .default("false")
    .parse(process.env.INVITE_EMAIL_CONFIRMATION) === "true";
const register = credentials
  .extend({
    name: z.string().trim().min(2).max(90),
    token: z.string().trim().length(43),
    terms: z.literal(true),
  })
  .strict();
async function reserve(
  tx: Prisma.TransactionClient,
  data: z.infer<typeof register>,
) {
  const digest = hash(data.token);
  const { count } = await tx.invitation.updateMany({
    where: {
      hash: digest,
      status: "AVAILABLE",
      expiresAt: { gt: new Date() },
      OR: [{ email: null }, { email: data.email }],
    },
    data: { status: "RESERVED", reservedAt: new Date() },
  });
  if (!count) throw invalid();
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
export async function complete(
  tx: Prisma.TransactionClient,
  id: string,
  providerId?: string,
  encoded?: string,
  verified = !requireConfirmation,
) {
  const r = await tx.redemption.findUniqueOrThrow({ where: { id } });
  if (r.phase === "DONE")
    return tx.user.findUniqueOrThrow({ where: { id: r.providerId! } });
  const user = await tx.user.create({
    data: {
      id: providerId,
      name: r.name,
      email: r.email,
      role: "STUDENT",
      verified,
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
async function signup(data: z.infer<typeof register>) {
  if (local) {
    const encoded = await password(data.password);
    return db.$transaction(async (tx) =>
      complete(tx, (await reserve(tx, data)).id, undefined, encoded),
    );
  }
  const reservation = await db.$transaction((tx) => reserve(tx, data));
  const result = await admin!.createUser({
    email: data.email,
    password: data.password,
    email_confirm: !requireConfirmation,
    app_metadata: { redemption: reservation.id },
  });
  if (
    result.error ||
    !result.data.user ||
    (!requireConfirmation && !result.data.user.email_confirmed_at)
  )
    throw invalid();
  const id = result.data.user.id;
  return db.$transaction((tx) => complete(tx, reservation.id, id));
}
@Controller("auth")
export class Accounts {
  @Get("invitation-policy") policy() {
    return { requireConfirmation, local };
  }
  @Post("register-with-invitation") async register(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    let user: User;
    try {
      user = await signup(register.parse(body));
    } catch {
      await audit(null, "Cadastro recusado ou pendente");
      throw invalid();
    }
    if (!requireConfirmation) {
      if (user.role !== "STUDENT" || !user.verified) throw invalid();
      await this.startSession(user, res);
      return this.policy();
    }
    try {
      await mail(user, "verify");
    } catch {
      throw new ConflictException(
        "Conta criada. Solicite um novo código de confirmação.",
      );
    }
    return this.policy();
  }
  @Post("login") async login(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const data = credentials
      .extend({
        otp: z
          .string()
          .regex(/^\d{6}$/)
          .optional(),
      })
      .parse(body);
    const user = await db.user.findUnique({ where: { email: data.email } });
    if (!(await authenticate(user, data.password, data.otp)))
      return { mfa: true };
    await this.startSession(user!, res);
    return { mfa: false };
  }
  private async startSession(user: User, res: Response) {
    const raw = token();
    const expires = after(user.role === "OWNER" ? 3600 : 28800);
    await db.$transaction(async (tx) => {
      const [account] = await tx.$queryRaw<
        Pick<User, "blocked" | "verified" | "password" | "mfa" | "role">[]
      >`SELECT blocked,verified,password,mfa,role FROM "User" WHERE id=${user.id}::uuid FOR UPDATE`;
      if (
        !account ||
        account.blocked ||
        !account.verified ||
        account.role !== user.role ||
        account.password !== user.password ||
        account.mfa !== user.mfa
      )
        throw invalid();
      await tx.session.create({
        data: { hash: hash(raw), userId: user.id, expires },
      });
    });
    res.cookie("mt", raw, {
      httpOnly: true,
      sameSite: "strict",
      secure: production,
      path: "/api",
      expires,
    });
  }
  @UseGuards(Access) @Get("me") me(@Account() u: User) {
    return db.user.findUnique({ where: { id: u.id }, select: summary });
  }
  @Post("logout") async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await db.session.deleteMany({
      where: { hash: hash(req.cookies.mt || "") },
    });
    res.clearCookie("mt", { path: "/api" });
    return { ok: true };
  }
  @Post("request-code") async request(@Body() body: unknown) {
    const data = z
      .object({ email, purpose: z.enum(["verify", "reset"]) })
      .parse(body);
    if (!requireConfirmation && data.purpose === "verify") throw invalid();
    const u = await db.user.findUnique({ where: { email: data.email } });
    if (u && !u.blocked && (data.purpose === "reset" || !u.verified))
      await mail(u, data.purpose).catch(() => undefined);
    return { local };
  }
  @Post("confirm") async confirm(@Body() body: unknown) {
    const data = z
      .object({
        email,
        purpose: z.enum(["verify", "reset"]),
        code: z.string().trim().min(6).max(64),
        password: pass.optional(),
      })
      .parse(body);
    const reset = data.purpose === "reset";
    if (!requireConfirmation && !reset) throw invalid();
    const u = await db.user.findUnique({ where: { email: data.email } });
    if (!u || u.blocked || (reset && !data.password)) throw invalid();
    if (!local) {
      const client = auth();
      const result = await client.verifyOtp({
        email: u.email,
        token: data.code,
        type: reset ? "recovery" : "email",
      });
      if (result.error || result.data.user?.id !== u.id) throw invalid();
      if (reset && (await client.updateUser({ password: data.password })).error)
        throw invalid();
      await client.signOut();
    }
    const encoded = local && reset ? await password(data.password!) : undefined;
    await db.$transaction(async (tx) => {
      if (local) {
        const { count } = await tx.code.deleteMany({
          where: {
            userId: u.id,
            hash: hash(data.code),
            expires: { gt: new Date() },
            purpose: data.purpose,
          },
        });
        if (!count) throw invalid();
      }
      await tx.user.update({
        where: { id: u.id },
        data: reset ? { password: encoded } : { verified: true },
      });
      if (reset) await tx.session.deleteMany({ where: { userId: u.id } });
    });
    return { ok: true };
  }
}
@Controller("admin")
@UseGuards(Access, Owner)
export class Administration {
  @Get("invitations") async invitations() {
    const rows = await db.invitation.findMany({
      omit: { hash: true },
      include: { student: { select: { email: true } } },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => ({
      ...r,
      status:
        r.status === "AVAILABLE" && r.expiresAt <= new Date()
          ? "EXPIRED"
          : r.status,
    }));
  }
  @Post("invitations") async invite(@Body() body: unknown, @Account() u: User) {
    const data = z
      .object({
        email: email.optional(),
        days: z.number().int().min(1).max(90),
        note: z.string().trim().max(200).optional(),
      })
      .strict()
      .parse(body);
    const raw = token();
    const id = await db.$transaction(async (tx) => {
      const invite = await tx.invitation.create({
        data: {
          email: data.email,
          note: data.note,
          creatorId: u.id,
          hash: hash(raw),
          suffix: raw.slice(-5),
          expiresAt: after(data.days * 86400),
        },
      });
      await tx.audit.create({
        data: { actorId: u.id, action: "Convite gerado", target: invite.id },
      });
      return invite.id;
    });
    return { id, token: raw };
  }
  @Post("invitations/:id/revoke") async revoke(
    @Param("id") id: string,
    @Account() u: User,
  ) {
    await db.$transaction(async (tx) => {
      const result = await tx.invitation.updateMany({
        where: {
          id: uuid.parse(id),
          status: "AVAILABLE",
          expiresAt: { gt: new Date() },
        },
        data: { status: "REVOKED", revokerId: u.id, revokedAt: new Date() },
      });
      if (!result.count)
        throw new ConflictException("Este convite já não está disponível.");
      await tx.audit.create({
        data: { actorId: u.id, action: "Convite revogado", target: id },
      });
    });
    return { ok: true };
  }
  @Get("users") users() {
    return db.user.findMany({
      select: summary,
      orderBy: { createdAt: "desc" },
    });
  }
  @Post("users/:id/status") async block(
    @Param("id") id: string,
    @Body() body: unknown,
    @Account() u: User,
  ) {
    const { blocked } = z.object({ blocked: z.boolean() }).parse(body);
    await db.$transaction(async (tx) => {
      const result = await tx.user.updateMany({
        where: { id: uuid.parse(id), role: "STUDENT" },
        data: { blocked },
      });
      if (!result.count) throw invalid();
      if (blocked) await tx.session.deleteMany({ where: { userId: id } });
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
  @Get("audit") logs() {
    return db.audit.findMany({
      orderBy: { createdAt: "desc" },
      take: 150,
      include: { actor: { select: { name: true } } },
    });
  }
  @Get("questions") content() {
    return db.question.findMany({ orderBy: { createdAt: "desc" } });
  }
  @Post("questions") async draft(@Body() body: unknown, @Account() u: User) {
    const field = z.string().trim().min(3).max(3000);
    const data = z
      .object({
        area: z.enum(areas),
        topic: field,
        prompt: field,
        options: z.array(field).length(4),
        correct: z.number().int().min(0).max(3),
        explanation: field,
        source: z.url({ protocol: /^https$/ }),
      })
      .strict()
      .parse(body);
    const q = await db.question.create({ data });
    await audit(u.id, "Rascunho criado", q.id);
    return q;
  }
}
