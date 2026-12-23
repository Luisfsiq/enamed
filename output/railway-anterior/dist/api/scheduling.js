"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.schedule = schedule;
function schedule(card, grade, now = new Date()) {
    const q = [1, 3, 4, 5][grade];
    const ease = Math.max(1.3, Math.round((card.ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)) * 100) /
        100);
    const repetitions = q < 3 ? 0 : card.repetitions + 1;
    const interval = repetitions === 0
        ? 0
        : repetitions === 1
            ? 1
            : repetitions === 2
                ? 6
                : Math.min(3650, Math.round(card.interval * ease));
    return {
        ease,
        interval,
        repetitions,
        due: new Date(now.getTime() + (interval ? interval * 86400000 : 600000)),
    };
}
