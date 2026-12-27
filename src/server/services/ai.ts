import { GoogleGenAI } from '@google/genai'
import type { AiFrame, AiSummaryInput, AiSummaryResult } from '@shared/types'

const MODEL = 'gemini-helium'
const MAX_FRAMES = 40

let client: GoogleGenAI | null = null

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    throw new Error(
      'El servicio de resumen IA no está disponible en este momento. Verifica la configuración de GEMINI_API_KEY en el servidor.'
    )
  }
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    })
  }
  return client
}

const SYSTEM_TEXT = [
  'Eres un editor experto en cine y series. El usuario te dará los datos generales de una obra y el episodio que está viendo.',
  'Debes redactar un resumen claro del episodio en español natural.',
  '',
  'Formato de salida (texto plano, sin títulos Markdown #):',
  'Primer párrafo: entre 3 y 5 frases que resuman el conflicto y el tono de este episodio.',
  'Luego, en una línea nueva escribe «Puntos clave» y lista de 3 a 5 elementos con «- ».',
  'Luego, en una línea nueva escribe «Qué observar» y lista de 2 a 3 elementos con «- ».',
  '',
  'Reglas:',
  '1. No inventes escenas exactas ni diálogos que no puedas confirmar a partir de los datos dados.',
  '2. Si no conoces los detalles específicos del episodio, indícalo brevemente y céntrate en lo que sugiere la ficha y el punto de la serie.',
  '3. No uses frases de cortesía ni repitas literalmente los metadatos.',
  '4. Mantén todo en menos de 450 palabras y en español.'
].join('\n')

const SYSTEM_VISUAL = [
  'Eres un comentarista de cine y series. El usuario te dará los datos de la obra y una secuencia de fotogramas extraídos en orden cronológico del episodio actual, cada uno con su marca de tiempo.',
  'Redacta lo que ocurre realmente en este episodio a partir de lo que se ve en las imágenes.',
  '',
  'Formato de salida (texto plano, sin títulos Markdown #):',
  'Primer párrafo: entre 3 y 6 frases describiendo el desarrollo cronológico del episodio.',
  'Luego, en una línea nueva escribe «Momentos clave» y lista de 4 a 8 entradas con «- [mm:ss] descripción», agrupando fotogramas consecutivos.',
  'Luego, en una línea nueva escribe «Destacados del episodio» y lista de 2 a 4 entradas con «- ».',
  '',
  'Reglas:',
  '1. Los fotogramas no tienen audio. Puedes citar subtítulos visibles en pantalla, pero no inventes diálogos ni nombres que no se puedan confirmar.',
  '2. Si la mayoría de las imágenes son créditos, pantalla negra o estática, indícalo directamente en el primer párrafo.',
  '3. Sin saludos ni relleno. Máximo 550 palabras en español.'
].join('\n')

function nonEmpty(label: string, value?: string): string {
  const text = (value ?? '').trim()
  return text ? `${label}: ${text}` : ''
}

function buildUser(input: AiSummaryInput): string {
  const meta = [
    nonEmpty('Título', input.vodName),
    nonEmpty('Tipo', input.typeName),
    nonEmpty('Año', input.year),
    nonEmpty('Región', input.area),
    nonEmpty('Dirección', input.director),
    nonEmpty('Reparto', input.actor),
    nonEmpty('Puntuación', input.score),
    nonEmpty('Nota', input.remarks)
  ].filter(Boolean)

  const total = input.epTotal > 0 ? input.epTotal : '?'
  const line = input.lineName ? `, línea «${input.lineName}»` : ''
  const episode = `Episodio actual: ${input.epName} (episodio ${input.epIndex + 1} de ${total}${line})`
  const intro = (input.content ?? '').trim()

  return [
    '[Ficha de la obra]',
    meta.join('\n'),
    '',
    episode,
    intro ? `\n[Sinopsis general]\n${intro.slice(0, 1200)}` : ''
  ]
    .filter((part) => part !== '')
    .join('\n')
}

function stamp(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const m = Math.floor(s / 60)
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export async function summarizeEpisode(input: AiSummaryInput): Promise<AiSummaryResult> {
  const ai = getClient()
  const startedAt = Date.now()
  try {
    const interaction = await ai.interactions.create({
      model: MODEL,
      input: buildUser(input),
      system_instruction: SYSTEM_TEXT,
      generation_config: { thinking_level: 'low' },
      store: false
    })
    const text = interaction.output_text?.trim() ?? ''
    if (!text) {
      throw new Error('No se recibió texto del servicio de resumen. Inténtalo de nuevo.')
    }
    return {
      text,
      model: MODEL,
      ms: Date.now() - startedAt
    }
  } catch (err) {
    const msg = (err as Error)?.message || 'Error desconocido al generar el resumen.'
    throw new Error(`No se pudo generar el resumen: ${msg}`)
  }
}

export async function summarizeEpisodeVisual(
  input: AiSummaryInput,
  frames: AiFrame[]
): Promise<AiSummaryResult> {
  const usable = frames
    .filter((f) => typeof f?.b64 === 'string' && f.b64.length > 64)
    .slice(0, MAX_FRAMES)
  if (!usable.length) return summarizeEpisode(input)

  const ai = getClient()
  const startedAt = Date.now()
  const blocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [
    { type: 'text', text: buildUser(input) },
    {
      type: 'text',
      text: `\n[Fotogramas cronológicos] ${usable.length} capturas con su marca de tiempo:`
    }
  ]

  for (const frame of usable) {
    blocks.push({ type: 'text', text: `[${stamp(frame.t)}]` })
    blocks.push({
      type: 'image',
      mime_type: 'image/jpeg',
      data: frame.b64
    })
  }

  try {
    const interaction = await ai.interactions.create({
      model: MODEL,
      input: blocks,
      system_instruction: SYSTEM_VISUAL,
      generation_config: { thinking_level: 'low' },
      store: false
    })
    const text = interaction.output_text?.trim() ?? ''
    if (!text) {
      throw new Error('No se recibió texto del análisis visual. Inténtalo de nuevo.')
    }
    return {
      text,
      model: MODEL,
      ms: Date.now() - startedAt
    }
  } catch (err) {
    const msg = (err as Error)?.message || 'Error desconocido al analizar los fotogramas.'
    throw new Error(`No se pudo generar el resumen visual: ${msg}`)
  }
}
