"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.formatCOP = formatCOP;
const cop = new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
});
function formatCOP(value) {
    return cop.format(Math.round(Number(value) || 0));
}
//# sourceMappingURL=format.js.map