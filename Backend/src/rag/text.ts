/**
 * Text normalization shared by indexing and querying, so documents and
 * questions are reduced to the same terms. Handles English, Filipino and
 * Taglish: Filipino words are mapped to the English terms the knowledge pack
 * uses, then a light English stemmer folds plurals and verb endings.
 */

const STOP_WORDS = new Set((
  // English function words, question words and question phrasing
  'a an and are as at be been being but by can could did do does doing for from had has have having how i if in into is ' +
  'it its me my mine of on or our please should so than that the their them then there these they this those to too was ' +
  'we were what when where which who whom why will with would you your yours about any also just get got may might must ' +
  'need want know tell im ive dont cant wont shall let us ok okay hi hello thanks thank happen happens happened mean ' +
  'means meaning pls plz really still already ever ' +
  // Filipino and Taglish function words, fillers and verb affixes split off by hyphens (mag-enroll -> enroll)
  'ang ng mga sa na ay at ko ako mo ka po opo ba naman lang din rin yung iyong kung para kasi pa nga si ni kay niya nila ' +
  'namin natin kami kayo sila ito iyan iyon dito doon diyan may mayroon meron wala hindi di ano anong saan paano bakit ' +
  'kailan sino alin ilan ilang gusto sana nang nung noong kapag pag pano pwede puwede maaari dapat kaya ganito yan yun ' +
  'tapos lng ung nyo niyo inyo atin amin akin iyo siya sya salamat ibig sabihin daw raw mag nag maka makapag naka ' +
  'nakapag ipag pinag paki'
).split(' '));

/**
 * Words mapped to the terms the knowledge pack uses: Filipino and Taglish
 * vocabulary, abbreviations, and English word families the small stemmer
 * cannot join (apply/application). Values are added as alternatives.
 */
const EXPANSIONS: Record<string, string[]> = {
  // Filipino and Taglish
  oras: ['hours', 'time'], bukas: ['open'], sarado: ['closed'], opisina: ['office'], tanggapan: ['office'],
  pila: ['queue', 'line'], katagal: ['long', 'processing', 'time'], tagal: ['long', 'processing', 'time'],
  araw: ['days'], magkano: ['fee', 'cost'], bayad: ['payment', 'fee'], bayarin: ['fee', 'payment'], presyo: ['fee'],
  halaga: ['fee'], kopya: ['copy'], sertipiko: ['certificate'], katibayan: ['certificate'],
  pagpapatala: ['enrollment'], marka: ['grade'], grado: ['grade'], bagsak: ['failed', 'back'], ibinagsak: ['failed'],
  pasado: ['passing'], liban: ['absences'], pagliban: ['absences'], lumipat: ['shift', 'change'],
  lipat: ['shift', 'change', 'moved'], kurso: ['program', 'course'], silid: ['room', 'classroom'], kwarto: ['room'],
  klase: ['class'], iskedyul: ['schedule'], pirma: ['signature', 'signatories'], lagda: ['signature'],
  kunin: ['claim'], kukuha: ['claim'], kumuha: ['take', 'claim'], ipakuha: ['representative', 'claim'],
  pahintulot: ['authorization'], tulong: ['help'], tagapayo: ['adviser'], yunit: ['units'],
  dagdag: ['add', 'extra', 'overload'], tanggalin: ['remove', 'drop'], alisin: ['remove'], nawala: ['lost'],
  nawalan: ['lost'], palit: ['change', 'replacement'], palitan: ['change'], humingi: ['request'],
  papeles: ['documents'], dokumento: ['document'], utang: ['balance'], iskolar: ['scholarship'],
  sakit: ['sick', 'illness'], reklamo: ['complaint'], desisyon: ['decision'], aprubahan: ['approve'],
  gradwasyon: ['graduation'], pagtatapos: ['graduation'], karangalan: ['honors'], pagsusulit: ['exam'],
  tigil: ['leave', 'stop'], pahinga: ['leave'], babalik: ['return'], bumalik: ['return'], hahabol: ['back', 'irregular'],
  kulang: ['missing', 'incomplete'], makapasok: ['access', 'sign'], nakalimutan: ['forgot'], burahin: ['delete'],
  abiso: ['notification'], notipikasyon: ['notification'], estudyante: ['student'], magulang: ['parent'],
  nanay: ['parent'], tatay: ['parent'], kapatid: ['representative', 'sibling'], pupunta: ['go', 'office'],
  // People and abbreviations
  mother: ['parent'], father: ['parent'], mom: ['parent'], dad: ['parent'], guardian: ['parent', 'representative'],
  prof: ['instructor'], propesor: ['instructor'], guro: ['instructor'], teacher: ['instructor'],
  professor: ['instructor'], sir: ['instructor'], maam: ['instructor'], tor: ['transcript', 'records'],
  coe: ['certificate', 'enrollment'], cor: ['registration'], prereq: ['prerequisite'], inc: ['incomplete'],
  loa: ['leave', 'absence'], gwa: ['weighted', 'average'], osa: ['student', 'affairs'], advisor: ['adviser'],
  subj: ['subject'], sched: ['schedule'], req: ['request'],
  // English word families and close synonyms
  enrol: ['enrollment'], enroll: ['enrollment'], enrolment: ['enrollment'], apply: ['application'],
  application: ['apply'], pay: ['payment'], paying: ['payment'], attend: ['attendance'], attending: ['attendance'],
  withdraw: ['withdrawal'], graduate: ['graduation'], register: ['registration'], validate: ['validation'],
  consult: ['consultation'], approve: ['approval'], complete: ['completion'], submit: ['submission'],
  verify: ['verification'], transfer: ['transferee'], requirement: ['requirements'], sick: ['illness', 'medical'],
  ill: ['illness', 'medical'], moved: ['room', 'change'], relocated: ['room', 'change'], venue: ['room'],
  drop: ['dropping'], fail: ['failed', 'failures'], failing: ['failed', 'failures'],
};

/** Two-word phrases that mean something neither word means alone. */
const PHRASES: Record<string, string[]> = {
  'come back': ['return', 'readmission'],
  'go back': ['return', 'readmission'],
  'stop studying': ['leave', 'absence', 'stop', 'study'],
  'stop schooling': ['leave', 'absence', 'stop'],
  'drop out': ['withdraw', 'withdrawal', 'leave'],
  'class card': ['grade'],
};

/** Grade values (5.0, 5.00, 1.25) become one token so "5.0" matches "5.00". */
function normalizeGrades(text: string): string {
  return text.replace(/\b([1-5])\.(\d{1,2})\b/g, (_match, whole: string, decimals: string) => ` grade${whole}${decimals.padEnd(2, '0')} `);
}

/** Lowercase, strip accents and punctuation, split into raw words. */
export function words(text: string): string[] {
  return normalizeGrades(text)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** A deliberately small English stemmer: consistent for documents and questions. */
export function stem(word: string): string {
  if (word.length <= 3 || /^\d+$/.test(word) || word.startsWith('grade') && /\d/.test(word)) return word;
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith('sses')) return word.slice(0, -2);
  if (/(ches|shes|xes|zes)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
  if (word.endsWith('ing') && word.length > 5) return undouble(word.slice(0, -3));
  if (word.endsWith('ed') && word.length > 4) return undouble(word.slice(0, -2));
  return word;
}

/** stopp -> stop, dropp -> drop (but keep fall, pass, buzz). */
function undouble(word: string): string {
  return /([b-df-hj-kmnp-rtv-z])\1$/.test(word) && !/(ll|ss|zz)$/.test(word) ? word.slice(0, -1) : word;
}

/** Index terms for document text (no query expansion). */
export function documentTerms(text: string): string[] {
  return words(text).filter(word => word.length > 1 && !STOP_WORDS.has(word)).map(stem);
}

/**
 * One idea in the question: the word as written plus the terms it maps to.
 * Scoring counts each concept once, at its best-matching variant, so an
 * expansion never double-counts a word.
 */
export interface QueryConcept {
  term: string;
  variants: string[];
}

export function queryConcepts(text: string): QueryConcept[] {
  const all = words(text);
  const concepts = new Map<string, Set<string>>();
  const consumed = new Set<number>();

  for (let index = 0; index < all.length - 1; index += 1) {
    const phrase = `${all[index]} ${all[index + 1]}`;
    const meaning = PHRASES[phrase];
    if (!meaning) continue;
    concepts.set(phrase, new Set(meaning.map(stem)));
    consumed.add(index);
    consumed.add(index + 1);
  }

  all.forEach((word, index) => {
    if (consumed.has(index) || word.length <= 1 || STOP_WORDS.has(word)) return;
    const term = stem(word);
    const variants = concepts.get(term) ?? new Set([term]);
    for (const extra of EXPANSIONS[word] ?? []) variants.add(stem(extra));
    concepts.set(term, variants);
  });
  return [...concepts].map(([term, variants]) => ({ term, variants: [...variants] }));
}
