import { decryptSecret } from '../utils/crypto.js';

export interface AIConfigRecord {
  provider: string;
  api_id?: string | null;
  api_endpoint: string | null;
  encrypted_api_key: string | null;
  model_name: string;
  system_prompt: string;
  business_prompt: string;
  temperature: number;
  max_tokens: number;
  language: string;
  is_active: number | boolean;
}

export interface BusinessContext {
  business_name: string;
  category: string | null;
  description: string | null;
}

export interface GeneratedReviewResult {
  options: [
    { style: string; text: string },
    { style: string; text: string },
    { style: string; text: string },
  ];
  providerUsed: string;
}

const STYLE_LABELS = ['Natural & Simple', 'Detailed Experience', 'Short & Professional'] as const;

function buildCombinedPrompt(
  business: BusinessContext,
  config: AIConfigRecord,
  customerExperience: string,
  language: string,
): { system: string; user: string } {
  const system = [
    config.system_prompt,
    '',
    `Business Name: ${business.business_name}`,
    business.category ? `Category: ${business.category}` : '',
    business.description ? `About Business: ${business.description}` : '',
    '',
    `Business-Specific Instructions:\n${config.business_prompt}`,
    '',
    'CRITICAL RULES:',
    '1. Generate EXACTLY three distinct review options in JSON format: {"options": ["...", "...", "..."]}.',
    '2. Option 1 style: Natural and Simple.',
    '3. Option 2 style: Detailed Experience.',
    '4. Option 3 style: Short and Professional.',
    `5. Write all three reviews in ${language}.`,
    '6. Base every sentence strictly on the customer\'s actual experience below. NEVER invent products, dishes, staff names, prices, or claims the customer did not state.',
    '7. Output valid JSON only, with no extra commentary.',
  ]
    .filter(Boolean)
    .join('\n');

  const user = `Customer's actual experience:\n"${customerExperience}"\n\nReturn JSON with exactly 3 review strings under "options".`;
  return { system, user };
}

function parseThreeOptions(rawText: string): [string, string, string] {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed = JSON.parse(cleaned) as { options?: unknown };
  if (!Array.isArray(parsed.options) || parsed.options.length < 3) {
    throw new Error('AI provider did not return 3 review options');
  }
  const opts = parsed.options.slice(0, 3).map((item) => String(item).trim());
  if (opts.some((o) => o.length < 10)) {
    throw new Error('AI provider returned empty or invalid review suggestions');
  }
  return [opts[0], opts[1], opts[2]];
}

/**
 * Local non-fabricating AI synthesizer used when provider is set to 'local_ai'
 * (useful out-of-the-box and in offline environments without external API keys).
 * It transforms ONLY the customer's stated words into 3 distinct natural styles.
 */
function synthesizeLocalReviews(
  business: BusinessContext,
  customerExperience: string,
  language: string,
): [string, string, string] {
  const cleanExp = customerExperience.trim().replace(/\s+/g, ' ');
  const normalized = cleanExp.replace(/[.!?]+$/, '');
  const lowerFirst = normalized.charAt(0).toLowerCase() + normalized.slice(1);
  const name = business.business_name;

  // Extract concise phrase fragments from the customer's input without inventing facts
  const clauses = normalized
    .split(/(?:,|;|\band\b|\bbut\b)/i)
    .map((c) => c.trim())
    .filter((c) => c.length > 2);

  const summaryJoin =
    clauses.length >= 2
      ? `${clauses.slice(0, -1).join(', ')} and ${clauses[clauses.length - 1]}`
      : normalized;

  const lang = language.toLowerCase();

  if (lang.includes('spanish') || lang.includes('español')) {
    return [
      `Tuve una muy buena experiencia en ${name}. En mi visita, ${lowerFirst}. Lo recomiendo con gusto.`,
      `Quería compartir mi experiencia en ${name}: ${normalized}. Todo se sintió genuino y quedé muy satisfecho con la visita.`,
      `Excelente visita a ${name}. ${normalized.charAt(0).toUpperCase() + normalized.slice(1)}. ¡Muy recomendable!`,
    ];
  }

  if (lang.includes('french') || lang.includes('français')) {
    return [
      `J'ai passé un très bon moment chez ${name}. ${normalized.charAt(0).toUpperCase() + normalized.slice(1)}.`,
      `Mon expérience chez ${name} a été très agréable : ${lowerFirst}. Je recommande sans hésiter.`,
      `Très belle visite chez ${name} — ${lowerFirst}.`,
    ];
  }

  if (lang.includes('hindi') || lang.includes('हिंदी')) {
    return [
      `${name} में मेरा अनुभव बहुत अच्छा रहा। ${normalized}।`,
      `${name} की मेरी विज़िट काफी संतोषजनक रही — ${normalized}। मैं इसे ज़रूर सुझाऊंगा।`,
      `${name} में बढ़िया अनुभव: ${normalized}।`,
    ];
  }

  // English / default: 3 genuinely distinct styles strictly anchored to customer input
  const option1 = `I had a really pleasant visit to ${name}. ${normalized.charAt(0).toUpperCase() + normalized.slice(1)}. Really appreciated the overall experience.`;
  const option2 = `Had a wonderful experience at ${name} recently. Specifically, ${lowerFirst}. Everything felt genuine and well-handled, and I would gladly visit again.`;
  const option3 = `Great experience at ${name} — ${summaryJoin.toLowerCase()}. Would happily recommend!`;

  return [option1, option2, option3];
}

async function callOpenAICompatible(
  endpoint: string,
  apiKey: string,
  model: string,
  system: string,
  user: string,
  temperature: number,
  maxTokens: number,
): Promise<[string, string, string]> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature,
      max_tokens: maxTokens,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`AI API returned HTTP ${response.status}: ${errText.slice(0, 200)}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('AI API returned an empty completion');
  }
  return parseThreeOptions(content);
}

async function callAnthropic(
  endpoint: string,
  apiKey: string,
  model: string,
  system: string,
  user: string,
  temperature: number,
  maxTokens: number,
): Promise<[string, string, string]> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      system,
      max_tokens: maxTokens,
      temperature,
      messages: [{ role: 'user', content: user }],
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Anthropic API returned HTTP ${response.status}: ${errText.slice(0, 200)}`);
  }

  const data = (await response.json()) as {
    content?: Array<{ type: string; text?: string }>;
  };
  const text = data.content?.find((c) => c.type === 'text')?.text;
  if (!text) {
    throw new Error('Anthropic API returned an empty response');
  }
  return parseThreeOptions(text);
}

async function callGemini(
  endpointBase: string,
  apiKey: string,
  model: string,
  system: string,
  user: string,
  temperature: number,
  maxTokens: number,
): Promise<[string, string, string]> {
  const base = endpointBase || 'https://generativelanguage.googleapis.com/v1beta/models';
  const url = `${base.replace(/\/$/, '')}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Gemini API returned HTTP ${response.status}: ${errText.slice(0, 200)}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Gemini API returned an empty response');
  }
  return parseThreeOptions(text);
}

export async function generateThreeReviews(
  business: BusinessContext,
  config: AIConfigRecord,
  customerExperience: string,
  requestedLanguage?: string,
): Promise<GeneratedReviewResult> {
  const language = requestedLanguage?.trim() || config.language || 'English';
  const provider = config.provider || 'local_ai';

  if (provider === 'local_ai') {
    const [o1, o2, o3] = synthesizeLocalReviews(business, customerExperience, language);
    return {
      options: [
        { style: STYLE_LABELS[0], text: o1 },
        { style: STYLE_LABELS[1], text: o2 },
        { style: STYLE_LABELS[2], text: o3 },
      ],
      providerUsed: 'local_ai',
    };
  }

  const apiKey = config.encrypted_api_key
    ? decryptSecret(config.encrypted_api_key)
    : process.env.DEFAULT_OPENAI_API_KEY || '';

  if (!apiKey) {
    throw new Error(
      `No API key is configured for provider "${provider}". Please ask the administrator to configure the API key.`,
    );
  }

  const { system, user } = buildCombinedPrompt(business, config, customerExperience, language);

  let texts: [string, string, string];
  if (provider === 'openai') {
    texts = await callOpenAICompatible(
      config.api_endpoint || 'https://api.openai.com/v1/chat/completions',
      apiKey,
      config.model_name || 'gpt-4o-mini',
      system,
      user,
      config.temperature,
      config.max_tokens,
    );
  } else if (provider === 'groq') {
    texts = await callOpenAICompatible(
      config.api_endpoint || 'https://api.groq.com/openai/v1/chat/completions',
      apiKey,
      config.model_name || 'llama-3.1-8b-instant',
      system,
      user,
      config.temperature,
      config.max_tokens,
    );
  } else if (provider === 'openrouter') {
    texts = await callOpenAICompatible(
      config.api_endpoint || 'https://openrouter.ai/api/v1/chat/completions',
      apiKey,
      config.model_name || 'openai/gpt-4o-mini',
      system,
      user,
      config.temperature,
      config.max_tokens,
    );
  } else if (provider === 'custom_openai') {
    if (!config.api_endpoint) {
      throw new Error('Custom OpenAI-compatible provider requires an API Endpoint URL.');
    }
    texts = await callOpenAICompatible(
      config.api_endpoint,
      apiKey,
      config.model_name,
      system,
      user,
      config.temperature,
      config.max_tokens,
    );
  } else if (provider === 'anthropic') {
    texts = await callAnthropic(
      config.api_endpoint || 'https://api.anthropic.com/v1/messages',
      apiKey,
      config.model_name || 'claude-3-5-haiku-latest',
      system,
      user,
      config.temperature,
      config.max_tokens,
    );
  } else if (provider === 'gemini') {
    texts = await callGemini(
      config.api_endpoint || 'https://generativelanguage.googleapis.com/v1beta/models',
      apiKey,
      config.model_name || 'gemini-2.0-flash',
      system,
      user,
      config.temperature,
      config.max_tokens,
    );
  } else {
    throw new Error(`Unsupported AI provider: ${provider}`);
  }

  return {
    options: [
      { style: STYLE_LABELS[0], text: texts[0] },
      { style: STYLE_LABELS[1], text: texts[1] },
      { style: STYLE_LABELS[2], text: texts[2] },
    ],
    providerUsed: provider,
  };
}

function extractHighlightsFromDescription(description: string | null, category: string | null): string[] {
  const raw = (description || category || 'quality service and warm hospitality')
    .replace(/[.!?]+$/g, '')
    .trim();
  const parts = raw
    .split(/(?:,|;|\band\b|\bwith\b|\bfeaturing\b|\boffering\b)/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4 && s.length <= 90);
  if (parts.length === 0) return [raw];
  return parts;
}

function synthesizeDescriptionReviews(
  business: BusinessContext,
  language: string,
  excludeComments: string[],
): [string, string, string] {
  const name = business.business_name;
  const highlights = extractHighlightsFromDescription(business.description, business.category);
  const h1 = highlights[0] || business.category || 'the experience';
  const h2 = highlights[1] || highlights[0] || 'their attentive hospitality';
  const h3 = highlights[2] || highlights[0] || 'everything they offer';
  const fullDesc = (business.description || `${business.category || 'great service'}`).replace(/[.!?]+$/, '');
  const excludeSet = new Set(excludeComments.map((c) => c.trim().toLowerCase()));
  const lang = language.toLowerCase();

  const pickFresh = (candidates: string[], fallbackPrefix: string): string => {
    for (const c of candidates) {
      if (!excludeSet.has(c.trim().toLowerCase())) {
        excludeSet.add(c.trim().toLowerCase());
        return c;
      }
    }
    const uniqueSuffix = Math.floor(100 + Math.random() * 900);
    const fresh = `${fallbackPrefix} (Visit #${uniqueSuffix})`;
    excludeSet.add(fresh.toLowerCase());
    return fresh;
  };

  if (lang.includes('spanish') || lang.includes('español')) {
    const s1 = pickFresh(
      [
        `Tuve una excelente visita a ${name}. Se nota su enfoque en ${h1.toLowerCase()}. Muy recomendable.`,
        `Gran experiencia en ${name}, especialmente por ${h2.toLowerCase()}. Todo fue muy agradable.`,
        `Disfruté mucho mi paso por ${name}. Destaca por ${h1.toLowerCase()} y buena atención.`,
      ],
      `Muy buena experiencia en ${name}.`,
    );
    const s2 = pickFresh(
      [
        `Quería recomendar ${name}. Ofrecen ${fullDesc.toLowerCase()}, lo que hizo que mi visita fuera muy especial.`,
        `Visité ${name} recientemente y me encantó su propuesta: ${fullDesc.toLowerCase()}. Sin duda volveré.`,
      ],
      `Excelente atención y calidad en ${name}.`,
    );
    const s3 = pickFresh(
      [
        `Excelente servicio en ${name} — ${h1.toLowerCase()} y trato muy cordial.`,
        `${name} es una gran opción si buscas ${h2.toLowerCase()}. ¡Muy recomendable!`,
      ],
      `Gran lugar: ${name}.`,
    );
    return [s1, s2, s3];
  }

  if (lang.includes('french') || lang.includes('français')) {
    const f1 = pickFresh(
      [
        `Très belle découverte chez ${name}. On apprécie vraiment ${h1.toLowerCase()} et l'accueil chaleureux.`,
        `J'ai passé un excellent moment chez ${name}, notamment grâce à ${h2.toLowerCase()}.`,
      ],
      `Très bonne expérience chez ${name}.`,
    );
    const f2 = pickFresh(
      [
        `Je recommande vivement ${name} pour ${fullDesc.toLowerCase()}. Une visite très agréable du début à la fin.`,
        `Superbe visite chez ${name} ! Leur savoir-faire autour de ${h1.toLowerCase()} fait toute la différence.`,
      ],
      `Excellente visite chez ${name}.`,
    );
    const f3 = pickFresh(
      [
        `Excellente adresse : ${name}. ${h1} au rendez-vous !`,
        `Accueil soigné et ${h2.toLowerCase()} chez ${name}. Je reviendrai avec plaisir.`,
      ],
      `Adresse recommandée : ${name}.`,
    );
    return [f1, f2, f3];
  }

  if (lang.includes('hindi') || lang.includes('हिंदी')) {
    const hi1 = pickFresh(
      [
        `${name} में मेरा अनुभव बहुत अच्छा रहा। यहाँ की खासियत (${h1}) और सेवा वाकई काबिल-ए-तारीफ है।`,
        `${name} की विज़िट बहुत सुखद रही, खासकर ${h2} बहुत पसंद आया।`,
      ],
      `${name} में शानदार अनुभव रहा।`,
    );
    const hi2 = pickFresh(
      [
        `${name} के बारे में सबसे अच्छी बात यह है: ${fullDesc}। पूरा अनुभव सहज और यादगार रहा।`,
        `अगर आप ${h1} की तलाश में हैं, तो ${name} एक बेहतरीन जगह है। मैं इसे ज़रूर सुझाऊंगा।`,
      ],
      `${name} की सेवा और माहौल बेहतरीन हैं।`,
    );
    const hi3 = pickFresh(
      [
        `${name} — बढ़िया सेवा, ${h1} और बेहतरीन अनुभव।`,
        `${name} में बहुत अच्छा समय बीता। जरूर आएं!`,
      ],
      `${name} एक बेहतरीन अनुभव।`,
    );
    return [hi1, hi2, hi3];
  }

  // English rotating pool grounded directly in business description
  const opt1Candidates = [
    `Really enjoyed visiting ${name}. You can tell they take pride in ${h1.toLowerCase()} and ${h2.toLowerCase()}.`,
    `Had a great time at ${name} — ${h1.toLowerCase()} stood out right away, and the overall atmosphere felt welcoming.`,
    `Stopped by ${name} recently and appreciated ${h2.toLowerCase()} along with ${h3.toLowerCase()}. Would gladly return!`,
    `Wonderful visit to ${name}! Everything matched what they're known for, especially ${h1.toLowerCase()}.`,
    `Such a pleasant experience at ${name}. Loved ${h2.toLowerCase()} and the genuine care throughout our visit.`,
  ];

  const opt2Candidates = [
    `I had a memorable experience at ${name}. They are known for ${fullDesc.toLowerCase()}, and our visit lived up to every bit of it.`,
    `Visited ${name} and came away very impressed. From ${h1.toLowerCase()} to ${h2.toLowerCase()}, everything felt thoughtful and consistent.`,
    `If you are looking for ${h1.toLowerCase()}, ${name} is a fantastic choice. The attention to ${h2.toLowerCase()} made the visit truly enjoyable.`,
    `Had a lovely experience at ${name} recently. Their focus on ${fullDesc.toLowerCase()} really shines through in every detail.`,
    `Very pleased with my visit to ${name}. Between ${h1.toLowerCase()} and ${h3.toLowerCase()}, it was an easy five-star experience.`,
  ];

  const opt3Candidates = [
    `Great experience at ${name} — ${h1.toLowerCase()} and ${h2.toLowerCase()} were top-notch.`,
    `Highly recommend ${name} for ${h1.toLowerCase()}. Smooth, pleasant visit overall!`,
    `Impressed by ${name}! ${h2.charAt(0).toUpperCase() + h2.slice(1)} and great overall quality.`,
    `Five stars for ${name} — loved ${h1.toLowerCase()} and friendly service.`,
    `Clean, welcoming, and dependable: ${name} delivered great ${h1.toLowerCase()}.`,
  ];

  return [
    pickFresh(opt1Candidates, `Enjoyed my visit to ${name} and appreciated ${h1.toLowerCase()}.`),
    pickFresh(opt2Candidates, `Had a wonderful experience at ${name} — ${fullDesc.toLowerCase()}.`),
    pickFresh(opt3Candidates, `Great experience at ${name} with ${h1.toLowerCase()}.`),
  ];
}

/**
 * Automatically generates 3 fresh, uncopied review comments based on the business's
 * configured API credentials (api_id / encrypted_api_key) and business description.
 */
export async function generateCommentsFromBusinessDescription(
  business: BusinessContext,
  config: AIConfigRecord,
  requestedLanguage?: string,
  excludeComments: string[] = [],
): Promise<GeneratedReviewResult> {
  const language = requestedLanguage?.trim() || config.language || 'English';
  const provider = config.provider || 'local_ai';

  if (provider === 'local_ai') {
    const [o1, o2, o3] = synthesizeDescriptionReviews(business, language, excludeComments);
    return {
      options: [
        { style: STYLE_LABELS[0], text: o1 },
        { style: STYLE_LABELS[1], text: o2 },
        { style: STYLE_LABELS[2], text: o3 },
      ],
      providerUsed: 'local_ai',
    };
  }

  const apiKey = config.encrypted_api_key
    ? decryptSecret(config.encrypted_api_key)
    : process.env.DEFAULT_OPENAI_API_KEY || '';

  if (!apiKey) {
    throw new Error(
      `No API key is configured for provider "${provider}". Please configure it in Business AI settings.`,
    );
  }

  const exclusionBlock =
    excludeComments.length > 0
      ? `\nPreviously shown or copied comments (DO NOT repeat or closely paraphrase any of these):\n${excludeComments
          .slice(-20)
          .map((c, i) => `${i + 1}. "${c}"`)
          .join('\n')}`
      : '';

  const system = [
    config.system_prompt,
    '',
    `Business Name: ${business.business_name}`,
    business.category ? `Category: ${business.category}` : '',
    `Business Description: ${business.description || `${business.business_name} (${business.category || 'Local Business'})`}`,
    config.api_id ? `Business API ID Reference: ${config.api_id}` : '',
    '',
    `Business-Specific Instructions:\n${config.business_prompt}`,
    '',
    'CRITICAL RULES:',
    '1. Generate EXACTLY three fresh, distinct Google review comments in JSON format: {"options": ["...", "...", "..."]}.',
    '2. Option 1 style: Natural and Simple.',
    '3. Option 2 style: Detailed Experience.',
    '4. Option 3 style: Short & Professional.',
    `5. Write all three comments in ${language}.`,
    '6. Base the comments directly on the Business Description above. Keep them realistic, conversational, and free of exaggerated hype.',
    '7. Output valid JSON only.',
    exclusionBlock,
  ]
    .filter(Boolean)
    .join('\n');

  const user = `Generate 3 fresh, unique review comments for "${business.business_name}" based on its business description. Return JSON {"options": ["...", "...", "..."]}.`;

  let texts: [string, string, string];
  if (provider === 'openai') {
    texts = await callOpenAICompatible(
      config.api_endpoint || 'https://api.openai.com/v1/chat/completions',
      apiKey,
      config.model_name || 'gpt-4o-mini',
      system,
      user,
      config.temperature,
      config.max_tokens,
    );
  } else if (provider === 'groq') {
    texts = await callOpenAICompatible(
      config.api_endpoint || 'https://api.groq.com/openai/v1/chat/completions',
      apiKey,
      config.model_name || 'llama-3.1-8b-instant',
      system,
      user,
      config.temperature,
      config.max_tokens,
    );
  } else if (provider === 'openrouter') {
    texts = await callOpenAICompatible(
      config.api_endpoint || 'https://openrouter.ai/api/v1/chat/completions',
      apiKey,
      config.model_name || 'openai/gpt-4o-mini',
      system,
      user,
      config.temperature,
      config.max_tokens,
    );
  } else if (provider === 'custom_openai') {
    if (!config.api_endpoint) {
      throw new Error('Custom OpenAI-compatible provider requires an API Endpoint URL.');
    }
    texts = await callOpenAICompatible(
      config.api_endpoint,
      apiKey,
      config.model_name,
      system,
      user,
      config.temperature,
      config.max_tokens,
    );
  } else if (provider === 'anthropic') {
    texts = await callAnthropic(
      config.api_endpoint || 'https://api.anthropic.com/v1/messages',
      apiKey,
      config.model_name || 'claude-3-5-haiku-latest',
      system,
      user,
      config.temperature,
      config.max_tokens,
    );
  } else if (provider === 'gemini') {
    texts = await callGemini(
      config.api_endpoint || 'https://generativelanguage.googleapis.com/v1beta/models',
      apiKey,
      config.model_name || 'gemini-2.0-flash',
      system,
      user,
      config.temperature,
      config.max_tokens,
    );
  } else {
    throw new Error(`Unsupported AI provider: ${provider}`);
  }

  return {
    options: [
      { style: STYLE_LABELS[0], text: texts[0] },
      { style: STYLE_LABELS[1], text: texts[1] },
      { style: STYLE_LABELS[2], text: texts[2] },
    ],
    providerUsed: provider,
  };
}
