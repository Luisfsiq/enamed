"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.areas = void 0;
exports.today = today;
exports.addDays = addDays;
exports.plan = plan;
exports.score = score;
exports.areas = [
    "Clínica Médica",
    "Cirurgia Geral",
    "Ginecologia e Obstetrícia",
    "Pediatria",
    "Medicina de Família e Comunidade",
    "Saúde Mental",
    "Saúde Coletiva",
];
function today() {
    return new Intl.DateTimeFormat("sv-SE", {
        timeZone: "America/Sao_Paulo",
    }).format(new Date());
}
function addDays(date, n) {
    const d = new Date(date + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
}
function plan(start, days, hours, priority) {
    const order = [...new Set([...priority, ...exports.areas])];
    const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((date) => days.includes(new Date(date + "T12:00Z").getUTCDay()));
    const total = hours * 60;
    const blocks = Math.max(7, Math.ceil(total / 60));
    return Array.from({ length: blocks }, (_, i) => ({
        area: order[i % order.length],
        date: dates[Math.floor((i * dates.length) / blocks)],
        minutes: Math.floor(total / blocks) + Number(i < total % blocks),
    }));
}
function score(answers) {
    const answered = answers.filter((a) => a.selected !== null).length;
    const correct = answers.filter((a) => a.selected !== null && a.selected === a.question.correct).length;
    return {
        total: answers.length,
        answered,
        correct,
        wrong: answered - correct,
        omitted: answers.length - answered,
    };
}
