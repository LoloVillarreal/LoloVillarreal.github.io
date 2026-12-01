export const toolTitles = {
  timer: 'Descansos',
  plates: 'Barra y discos',
  convert: 'Conversor kg / lb',
  library: 'Biblioteca de ejercicios',
  calc: 'IMC, energía y macros',
  tips: 'Guía práctica',
  food: 'Ideas para comer',
} as const

export type ToolId = keyof typeof toolTitles

export function toolTitle(tool: string) {
  return Object.prototype.hasOwnProperty.call(toolTitles, tool) ? toolTitles[tool as ToolId] : 'Herramientas'
}
