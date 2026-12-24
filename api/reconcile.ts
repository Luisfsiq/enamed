import { db, admin } from "./core";
import { complete } from "./accounts";
async function reconcile() {
  if (!admin) throw Error("Somente para Supabase");
  const pending = await db.redemption.findMany({
    where: { phase: "RESERVED" },
  });
  for (let page = 1; pending.length; page++) {
    const { data, error } = await admin.listUsers({ page, perPage: 100 });
    if (error) throw error;
    for (const account of data.users) {
      const r = pending.find(
        (x) =>
          x.id === account.app_metadata.redemption && x.email === account.email,
      );
      if (r) {
        await db.$transaction((tx) =>
          complete(
            tx,
            r.id,
            account.id,
            undefined,
            !!account.email_confirmed_at,
          ),
        );
        pending.splice(pending.indexOf(r), 1);
      }
    }
    if (data.users.length < 100) break;
  }
  console.log(
    "Reservas ainda isoladas",
    pending.map((r) => r.id),
  );
}
reconcile().finally(() => db.$disconnect());
