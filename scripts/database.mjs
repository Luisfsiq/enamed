import { existsSync, mkdirSync, writeFileSync, unlinkSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import "dotenv/config";
const bin = resolve(
  "node_modules/@embedded-postgres/" +
    (process.platform === "win32" ? "windows" : process.platform) +
    "-" +
    process.arch +
    "/native/bin",
);
const path = resolve(".local/postgres");
const flags = ["-D", path];
const ctl = resolve(bin, "pg_ctl");
const opts = { stdio: "inherit", windowsHide: true };
if (process.argv[2] === "stop")
  execFileSync(ctl, [...flags, "stop", "-m", "fast"], opts);
else {
  mkdirSync(".local", { recursive: true });
  const prefix = "postgresql://postgres:";
  const suffix = "@127.0.0.1:55437/postgres";
  const url =
    process.env.DATABASE_URL ||
    prefix + randomBytes(32).toString("hex") + suffix;
  if (
    !url.startsWith(prefix) ||
    !url.endsWith(suffix) ||
    process.env.AUTH_MODE === "supabase"
  )
    throw Error("Use npm run migrate com banco externo.");
  if (!existsSync(".env"))
    writeFileSync(
      ".env",
      "DATABASE_URL=" +
        url +
        "\nAUTH_MODE=local\nAPP_ORIGIN=http://localhost:4200\n",
      { mode: 0o600, flag: "wx" },
    );
  if (!existsSync(path + "/PG_VERSION")) {
    const file = ".local/pgpw";
    writeFileSync(file, new URL(url).password + "\n", { mode: 0o600 });
    try {
      execFileSync(
        resolve(bin, "initdb"),
        [
          ...flags,
          "-U",
          "postgres",
          "--pwfile=" + file,
          "-A",
          "scram-sha-256",
          "-E",
          "UTF8",
          "--locale=C",
        ],
        opts,
      );
    } finally {
      unlinkSync(file);
    }
  }
  if (spawnSync(ctl, [...flags, "status"], { windowsHide: true }).status !== 0)
    execFileSync(
      ctl,
      [
        ...flags,
        "-l",
        resolve(".local/postgres.log"),
        "-o",
        "-p 55437 -h 127.0.0.1",
        "-w",
        "start",
      ],
      opts,
    );
}
