const cop = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
});

export function formatCOP(value: unknown): string {
  return cop.format(Math.round(Number(value) || 0));
}
