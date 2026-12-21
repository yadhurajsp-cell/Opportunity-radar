// Tags a listing with the platform's AI/ML topics from its own words.
// A transparent first pass; Milestone 4 adds AI classification on top.
// Slugs match packages/db seed TOPICS.

const RULES: [slug: string, patterns: RegExp[]][] = [
  ["generative-ai", [/\bgen(erative)?[\s-]?ai\b/i, /\bdiffusion model/i, /\bimage generation\b/i, /\bgenai\b/i]],
  ["llms", [/\bllms?\b/i, /\blarge language models?\b/i, /\bgpt[-\s]?\d/i, /\bprompt engineering\b/i, /\bfine[-\s]?tun/i]],
  ["ai-agents", [/\bai agents?\b/i, /\bagentic\b/i, /\bmulti[-\s]?agent\b/i, /\bautonomous agents?\b/i]],
  ["machine-learning", [/\bmachine learning\b/i, /\bML\b/, /\bpredictive model/i]],
  ["deep-learning", [/\bdeep learning\b/i, /\bneural networks?\b/i, /\btransformers?\b/i, /\bpytorch\b/i, /\btensorflow\b/i]],
  ["nlp", [/\bnatural language processing\b/i, /\bnlp\b/i, /\bspeech recognition\b/i, /\btext classification\b/i]],
  ["rag", [/\bretrieval[-\s]augmented\b/i, /\bRAG\b/, /\bvector (database|search|store)\b/i]],
  ["mlops", [/\bmlops\b/i, /\bmodel deployment\b/i, /\bllmops\b/i]],
  ["computer-vision", [/\bcomputer vision\b/i, /\bimage (recognition|classification|segmentation)\b/i, /\bobject detection\b/i, /\bopencv\b/i]],
  ["data-science", [/\bdata science\b/i, /\bdata scientist\b/i, /\bdata analytics\b/i, /\bkaggle\b/i, /\bbig data\b/i]],
  ["robotics", [/\brobotics?\b/i, /\brobots?\b/i, /\bdrones?\b/i, /\bROS2?\b/]],
  ["ai-research", [/\bresearch (paper|fellowship|internship|symposium)\b/i, /\bcall for papers\b/i, /\bai research\b/i]],
];

/** "AI" on its own is too broad to pick a topic, but it tells us the listing is AI-related. */
const GENERAL_AI = [/\bartificial intelligence\b/i, /\bAI\b/, /\bML\b/];

export function tagTopics(...texts: (string | null | undefined)[]): string[] {
  const text = texts.filter(Boolean).join("\n");
  return RULES.filter(([, patterns]) => patterns.some((p) => p.test(text))).map(([slug]) => slug);
}

/** True when the listing mentions AI/ML at all, even without a specific topic. */
export function mentionsAI(...texts: (string | null | undefined)[]): boolean {
  const text = texts.filter(Boolean).join("\n");
  return tagTopics(text).length > 0 || GENERAL_AI.some((p) => p.test(text));
}
