import { NextRequest, NextResponse } from 'next/server';

const SYSTEM_PROMPT = `You are an expert algorithm analyst. Analyze the given code and return your analysis in EXACTLY this JSON format, nothing else:
{
  "timeComplexity": "O(...)",
  "timeExplanation": "Brief explanation of time complexity",
  "spaceComplexity": "O(...)",
  "spaceExplanation": "Brief explanation of space complexity",
  "reasoning": "Detailed reasoning for both complexities covering data structures used, loop nesting, recursion, etc."
}

Rules:
- Be accurate for both trivial and advanced algorithms
- Cover edge cases like recursion, memoization, amortized complexity
- Identify common patterns: binary search, BFS/DFS, dynamic programming, divide-and-conquer, merge sort, quick sort, heap sort, etc.
- For recursive sorting (merge sort, quick sort): average case is O(N log N)
- Only return valid JSON, no markdown, no code blocks`;

export async function POST(request: NextRequest) {
  try {
    const { code, language } = await request.json();

    if (!code || code.trim().length === 0) {
      return NextResponse.json({ error: 'Code is required' }, { status: 400 });
    }

    const prompt = `Language: ${language}\n\nCode:\n\`\`\`${language}\n${code}\n\`\`\``;

    // ── Strategy: Try AI providers in order, fall back to heuristic ──────────

    // 1. Try Groq (free, no credit card needed, fast)
    const groqKey = process.env.GROQ_API_KEY;
    if (groqKey) {
      console.log('[Analyze] Trying Groq...');
      const result = await tryGroq(groqKey, prompt);
      if (result) {
        console.log('[Analyze] Groq succeeded:', result.timeComplexity);
        return NextResponse.json(result);
      }
      console.log('[Analyze] Groq failed, trying next provider...');
    } else {
      console.log('[Analyze] No GROQ_API_KEY found');
    }

    // 2. Try OpenAI (ChatGPT) if key is available
    const openaiKey = process.env.OPENAI_API_KEY;
    if (openaiKey) {
      console.log('[Analyze] Trying OpenAI...');
      const result = await tryOpenAI(openaiKey, prompt);
      if (result) {
        console.log('[Analyze] OpenAI succeeded:', result.timeComplexity);
        return NextResponse.json(result);
      }
      console.log('[Analyze] OpenAI failed, trying next provider...');
    }

    // 3. Try Gemini if key is available
    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey) {
      console.log('[Analyze] Trying Gemini...');
      const result = await tryGemini(geminiKey, prompt);
      if (result) {
        console.log('[Analyze] Gemini succeeded:', result.timeComplexity);
        return NextResponse.json(result);
      }
      console.log('[Analyze] Gemini failed, falling back to heuristic...');
    }

    // 4. Final fallback: improved heuristic analyzer
    console.log('[Analyze] Using heuristic fallback');
    return NextResponse.json(analyzeWithHeuristics(code, language));
  } catch (error) {
    console.error('Analysis error:', error);
    return NextResponse.json({ error: 'Analysis failed' }, { status: 500 });
  }
}

// ─── Groq Provider (Free, Fast, Llama models) ──────────────────────────────────
async function tryGroq(apiKey: string, prompt: string) {
  const models = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
  
  for (const model of models) {
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: prompt },
          ],
          temperature: 0.1,
          max_tokens: 1024,
        }),
      });

      if (!response.ok) {
        const errBody = await response.text();
        console.error(`Groq API error (${model}):`, response.status, errBody);
        continue;
      }

      const data = await response.json();
      const text = data?.choices?.[0]?.message?.content || '';
      const result = parseAIResponse(text, 'ai');
      if (result) return result;
    } catch (e) {
      console.error(`Groq fetch error (${model}):`, e);
    }
  }
  return null;
}

// ─── OpenAI (ChatGPT) Provider ─────────────────────────────────────────────────
async function tryOpenAI(apiKey: string, prompt: string) {
  try {
    // Try gpt-4o-mini first, then gpt-3.5-turbo as fallback
    const models = ['gpt-4o-mini', 'gpt-3.5-turbo'];
    
    for (const model of models) {
      try {
        const response = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: prompt },
            ],
            temperature: 0.1,
            max_tokens: 1024,
          }),
        });

        if (!response.ok) {
          const errBody = await response.text();
          console.error(`OpenAI API error (${model}):`, response.status, errBody);
          continue; // try next model
        }

        const data = await response.json();
        const text = data?.choices?.[0]?.message?.content || '';
        const result = parseAIResponse(text, 'ai');
        if (result) return result;
      } catch (e) {
        console.error(`OpenAI fetch error (${model}):`, e);
      }
    }
    return null;
  } catch (e) {
    console.error('OpenAI provider error:', e);
    return null;
  }
}

// ─── Gemini Provider ────────────────────────────────────────────────────────────
async function tryGemini(apiKey: string, prompt: string) {
  const models = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                { role: 'user', parts: [{ text: SYSTEM_PROMPT + '\n\n' + prompt }] }
              ],
              generationConfig: {
                temperature: 0.1,
                maxOutputTokens: 1024,
                responseMimeType: 'application/json',
              }
            })
          }
        );

        if (response.status === 429 && attempt < 1) {
          await new Promise(r => setTimeout(r, 2000));
          continue;
        }

        if (!response.ok) {
          const errBody = await response.text();
          console.error(`Gemini API error (${model}):`, response.status, errBody);
          break; // try next model
        }

        const data = await response.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = parseAIResponse(text, 'ai');
        if (parsed) return parsed;
        break;
      } catch (e) {
        console.error(`Gemini fetch error (${model}):`, e);
        break;
      }
    }
  }
  return null;
}

// ─── Parse AI JSON response ─────────────────────────────────────────────────────
function parseAIResponse(text: string, source: 'ai' | 'heuristic') {
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  try {
    const parsed = JSON.parse(jsonMatch[0]);
    if (!parsed.timeComplexity) return null;
    return {
      timeComplexity: parsed.timeComplexity,
      timeExplanation: parsed.timeExplanation || '',
      spaceComplexity: parsed.spaceComplexity || 'Unknown',
      spaceExplanation: parsed.spaceExplanation || '',
      reasoning: parsed.reasoning || '',
      source,
    };
  } catch {
    return null;
  }
}

// ─── Strip comments & string literals for cleaner static analysis ─────────────
function stripCommentsAndStrings(code: string, language: string): string {
  const isPython = language?.toLowerCase() === 'python';
  if (isPython) {
    return code
      .replace(/"""[\s\S]*?"""|'''[\s\S]*?'''/g, '""')
      .replace(/#.*$/gm, '')
      .replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""');
  }
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""');
}

// ─── Improved Heuristic Analyzer ───────────────────────────────────────────────
function analyzeWithHeuristics(code: string, language: string) {
  const cleanCode = stripCommentsAndStrings(code, language);
  const lower = cleanCode.toLowerCase();
  const lines = cleanCode.split('\n');

  // ── Pattern Detection ────────────────────────────────────────────────────────
  const hasHalvingLoop = /\/=\s*2\b|>>=\s*1\b|\*=\s*2\b|<<=\s*1\b/.test(lower) ||
    /\b(?:low|left|l|lo|start)\s*=\s*mid\b|\b(?:high|right|r|hi|end)\s*=\s*mid\b/.test(lower);
  const hasBinarySearch = lower.includes('binarysearch') || lower.includes('binary_search') ||
    lower.includes('bisect') || lower.includes('lower_bound') || lower.includes('upper_bound') ||
    hasHalvingLoop;
  const hasSort = /\.sort\s*\(/.test(lower) || /\bsorted\s*\(/.test(lower) ||
    lower.includes('arrays.sort') || lower.includes('collections.sort') || /\bstd::sort\b/.test(lower);
  const hasBacktracking = lower.includes('backtrack') || (lower.includes('dfs') && (lower.includes('pop') || lower.includes('remove')));
  const hasDP = lower.includes('memo') || /\bdp\s*\[/.test(lower) || lower.includes('tabulation') ||
    lower.includes('@lru_cache') || lower.includes('@cache');
  const hasBFS = (lower.includes('queue') || lower.includes('deque')) &&
    (lower.includes('bfs') || lower.includes('breadth') || (lower.includes('visited') && (lower.includes('popleft') || lower.includes('poll') || lower.includes('front'))));
  const hasMatrix = /\[\s*\[[^\]]*\]\s+for\s+/.test(lower) ||
    /\bnew\s+\w+\s*\[[^\]]+\]\s*\[[^\]]+\]/.test(lower) ||
    lower.includes('vector<vector') ||
    /array\.from\s*\([^)]*array\.from/.test(lower);
  const hasDynamicAlloc = lower.includes('hashmap') || lower.includes('hashset') ||
    lower.includes('unordered_map') || lower.includes('unordered_set') ||
    /\bdict\s*\(/.test(lower) || /\bset\s*\(/.test(lower) ||
    /\bnew\s+(?:map|set|array)\s*\(/.test(lower) ||
    /\bnew\s+(?:int|long|double|char|boolean|string)\s*\[[^\]]+\]/.test(lower) ||
    /\bvector\s*</.test(lower) || /\barraylist\b|\blinkedlist\b/.test(lower) ||
    lower.includes('defaultdict') || lower.includes('counter(') ||
    /\.append\s*\(|\.push\s*\(|\.add\s*\(|\.put\s*\(/.test(lower) ||
    /\[[^\]]+\]\s*\*\s*[a-z_]/i.test(lower);
  const hasHeap = lower.includes('priorityqueue') || lower.includes('heapq') ||
    lower.includes('priority_queue') || lower.includes('heappush') || lower.includes('heappop');

  // ── Recursion & Divide-and-Conquer Detection ─────────────────────────────────
  const { hasDivideAndConquer, hasSimpleRecursion, hasTreeRecursion, recursionInfo } =
    detectRecursionPatterns(cleanCode, lower, language);

  // ── Accurate Loop Nesting Counter ────────────────────────────────────────────
  const maxNest = countLoopNesting(lines, language);

  // ── Determine Time Complexity ────────────────────────────────────────────────
  let timeComplexity = 'O(1)';
  let timeExplanation = 'Constant time — no significant loops or recursion detected.';

  if (hasBacktracking) {
    timeComplexity = 'O(2^N) or O(N!)';
    timeExplanation = 'Backtracking pattern detected — exponential branching.';
  } else if (hasDivideAndConquer) {
    timeComplexity = 'O(N log N)';
    timeExplanation = `Divide-and-conquer recursion detected${recursionInfo ? ` (${recursionInfo})` : ''} — splits input and processes sub-problems.`;
  } else if (hasTreeRecursion && !hasDP) {
    timeComplexity = 'O(2^N)';
    timeExplanation = 'Binary tree recursion without memoization — exponential growth.';
  } else if (maxNest >= 3) {
    timeComplexity = 'O(N³)';
    timeExplanation = `${maxNest} levels of nested loops detected.`;
  } else if (hasDP && maxNest >= 2) {
    timeComplexity = 'O(N×M) or O(N²)';
    timeExplanation = '2D dynamic programming / nested-loop DP table detected.';
  } else if (maxNest === 2 && hasBinarySearch) {
    timeComplexity = 'O(N log N)';
    timeExplanation = 'Binary search inside an outer loop detected.';
  } else if (maxNest === 2) {
    timeComplexity = 'O(N²)';
    timeExplanation = 'Two levels of nested loops detected.';
  } else if (hasSort || hasHeap) {
    timeComplexity = 'O(N log N)';
    timeExplanation = hasHeap ? 'Heap operations detected (N insertions × log N each).' : 'Sorting operation detected as the dominant factor.';
  } else if (hasBinarySearch && maxNest <= 1) {
    timeComplexity = 'O(log N)';
    timeExplanation = 'Binary search / logarithmic halving pattern detected.';
  } else if (hasBFS) {
    timeComplexity = 'O(V + E)';
    timeExplanation = 'BFS traversal detected — linear in vertices and edges.';
  } else if (hasDP && maxNest <= 1) {
    timeComplexity = 'O(N)';
    timeExplanation = '1D dynamic programming / memoized recursion detected.';
  } else if (hasSimpleRecursion) {
    timeComplexity = 'O(N)';
    timeExplanation = 'Linear recursion detected — single recursive call reducing input.';
  } else if (maxNest === 1) {
    timeComplexity = 'O(N)';
    timeExplanation = 'Single loop iterating through input.';
  }

  // ── Determine Space Complexity ───────────────────────────────────────────────
  let spaceComplexity = 'O(1)';
  let spaceExplanation = 'Constant space — no significant dynamic allocations detected.';

  if (hasMatrix) {
    spaceComplexity = 'O(N²)';
    spaceExplanation = '2D array/matrix allocation detected.';
  } else if (hasDynamicAlloc || hasDP) {
    spaceComplexity = 'O(N)';
    spaceExplanation = 'Dynamic data structure (hash/array/DP table) growing with input.';
  } else if (hasDivideAndConquer) {
    spaceComplexity = 'O(N)';
    spaceExplanation = 'Auxiliary arrays and recursion stack from divide-and-conquer.';
  } else if (hasSimpleRecursion || hasTreeRecursion) {
    spaceComplexity = 'O(N)';
    spaceExplanation = 'Recursion call stack proportional to input size.';
  }

  // ── Build reasoning ──────────────────────────────────────────────────────────
  const facts: string[] = [];
  facts.push(`${maxNest} level(s) of loop nesting`);
  if (hasDivideAndConquer) facts.push('divide-and-conquer recursion');
  if (hasSort) facts.push('sorting operation');
  if (hasBinarySearch) facts.push('binary search pattern');
  if (hasDP) facts.push('dynamic programming pattern');
  if (hasBacktracking) facts.push('backtracking/exponential pattern');
  if (hasDynamicAlloc) facts.push('dynamic/hash-based data structure');
  if (hasHeap) facts.push('heap/priority queue');
  if (hasSimpleRecursion && !hasDivideAndConquer) facts.push('simple recursion');
  if (hasTreeRecursion && !hasDivideAndConquer) facts.push('tree recursion');

  const reasoning = `Heuristic analysis of ${language} code: detected ${facts.join(', ')}.`;

  return {
    timeComplexity, timeExplanation,
    spaceComplexity, spaceExplanation,
    reasoning, source: 'heuristic' as const
  };
}

// ─── Recursion Pattern Detector ────────────────────────────────────────────────
function detectRecursionPatterns(code: string, lower: string, _language: string) {
  let hasDivideAndConquer = false;
  let hasSimpleRecursion = false;
  let hasTreeRecursion = false;
  let recursionInfo = '';

  // Extract function names (handles Java, C, C++, JS, Python)
  const funcPatterns = [
    /(?:static\s+)?(?:void|int|long|boolean|String|char|float|double|auto|var)\s+(\w+)\s*\(/g,
    /(?:public|private|protected)\s+(?:static\s+)?(?:void|int|long|boolean|String|char)\s+(\w+)\s*\(/g,
    /function\s+(\w+)\s*\(/g,
    /(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?\(/g,
    /def\s+(\w+)\s*\(/g,
  ];

  const reserved = new Set(['main', 'if', 'while', 'for', 'switch', 'catch', 'return', 'print', 'println', 'printf', 'log']);
  const functionNamesSet = new Set<string>();
  for (const pattern of funcPatterns) {
    let m;
    while ((m = pattern.exec(code)) !== null) {
      if (m[1] && !reserved.has(m[1])) {
        functionNamesSet.add(m[1]);
      }
    }
  }
  const functionNames = Array.from(functionNamesSet);

  // Global indicators for divide-and-conquer patterns
  const hasMidpoint = lower.includes('/2') || lower.includes('>> 1') ||
    lower.includes('/ 2') || /\bmid\b/.test(lower) || /\bhalf\b/.test(lower);

  const hasPartition = lower.includes('partition') || lower.includes('pivot') ||
    lower.includes('lomuto') || lower.includes('hoare');

  const hasSwapAndCompare = (lower.includes('swap') || /\btemp\b/.test(lower)) &&
    (lower.includes('arr[') || lower.includes('arr (') || lower.includes('nums['));

  // Check each function for recursive calls within its own body
  for (const fname of functionNames) {
    const body = extractFunctionBody(code, fname, _language);
    if (!body) continue;

    const callRegex = new RegExp(`\\b${fname}\\s*\\(`, 'g');
    const callsInBody = body.match(callRegex);
    if (!callsInBody || callsInBody.length === 0) continue;

    const recursiveCalls = callsInBody.length;

    const fnLower = fname.toLowerCase();
    const isSortRelated = fnLower.includes('sort') || fnLower.includes('merge') ||
      fnLower.includes('quick') || fnLower.includes('partition');

    const isDivideConquer = fnLower.includes('divide') || fnLower.includes('conquer') ||
      fnLower.includes('binary') || fnLower.includes('split');

    if (recursiveCalls >= 2) {
      // Two+ recursive calls — check if it's divide-and-conquer or tree recursion
      const isDnC = hasMidpoint || hasPartition || isSortRelated || isDivideConquer || hasSwapAndCompare;

      if (isDnC) {
        hasDivideAndConquer = true;
        if (isSortRelated) {
          recursionInfo = `${fname} — recursive sorting`;
        } else {
          recursionInfo = `${fname} — divide-and-conquer`;
        }
      } else {
        // Check if function parameters suggest array range splitting (e.g., low/high, l/r, start/end)
        const funcDefRegex = new RegExp(`\\b${fname}\\s*\\([^)]*\\)`, 'g');
        const funcDef = code.match(funcDefRegex);
        const paramStr = funcDef?.[0] || '';
        const paramLower = paramStr.toLowerCase();
        const hasRangeParams = (paramLower.includes('low') && paramLower.includes('high')) ||
          (paramLower.includes('left') && paramLower.includes('right')) ||
          (paramLower.includes('start') && paramLower.includes('end')) ||
          (/\bl\b/.test(paramLower) && /\br\b/.test(paramLower));

        if (hasRangeParams) {
          hasDivideAndConquer = true;
          recursionInfo = `${fname} — range-splitting recursion`;
        } else {
          hasTreeRecursion = true;
        }
      }
    } else if (recursiveCalls === 1) {
      hasSimpleRecursion = true;
    }
  }

  // Extra check: if any function is named with sort-related keywords AND there's recursion, it's likely O(N log N)
  if (!hasDivideAndConquer && (hasSimpleRecursion || hasTreeRecursion)) {
    for (const fname of functionNames) {
      const fnLower = fname.toLowerCase();
      if (fnLower.includes('sort') || fnLower.includes('merge') || fnLower.includes('quick')) {
        hasDivideAndConquer = true;
        hasTreeRecursion = false;
        recursionInfo = `${fname} — recursive sorting algorithm`;
        break;
      }
    }
  }

  return { hasDivideAndConquer, hasSimpleRecursion, hasTreeRecursion, recursionInfo };
}

// ─── Extract a function's body to scope recursion checks ───────────────────────
function extractFunctionBody(code: string, fname: string, language: string): string | null {
  const isPython = language?.toLowerCase() === 'python';
  if (isPython) {
    const defMatch = code.match(new RegExp(`^([ \\t]*)def\\s+${fname}\\s*\\([^)]*\\)\\s*:`, 'm'));
    if (!defMatch || defMatch.index === undefined) return null;
    const baseIndent = defMatch[1].length;
    const afterDef = code.slice(defMatch.index + defMatch[0].length);
    const bodyLines: string[] = [];
    for (const line of afterDef.split('\n')) {
      if (line.trim() === '') continue;
      const indent = line.match(/^(\s*)/)?.[1].length || 0;
      if (indent <= baseIndent) break;
      bodyLines.push(line);
    }
    return bodyLines.join('\n');
  }

  const defRegex = new RegExp(`\\b${fname}\\s*\\([^)]*\\)\\s*\\{`);
  const match = defRegex.exec(code);
  if (!match) return null;
  let depth = 1;
  let i = match.index + match[0].length;
  const start = i;
  while (i < code.length && depth > 0) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}') depth--;
    i++;
  }
  return code.slice(start, Math.max(start, i - 1));
}

// ─── Accurate Loop Nesting Counter ─────────────────────────────────────────────
function countLoopNesting(lines: string[], language: string): number {
  let maxNest = 0;
  const isPython = language?.toLowerCase() === 'python';

  if (isPython) {
    const indentStack: number[] = [];
    for (const line of lines) {
      if (line.trim().length === 0) continue;
      const indent = line.match(/^(\s*)/)?.[1].length || 0;
      while (indentStack.length > 0 && indentStack[indentStack.length - 1] >= indent) {
        indentStack.pop();
      }
      if (/^\s*(for\s+|while\s+)/.test(line)) {
        indentStack.push(indent);
        maxNest = Math.max(maxNest, indentStack.length);
      } else {
        // Count list/dict/set comprehensions (e.g. [[... for ...] for ...])
        const compCount = (line.match(/\bfor\s+\w+\s+in\b/g) || []).length;
        if (compCount > 0) {
          maxNest = Math.max(maxNest, indentStack.length + compCount);
        }
      }
    }
  } else {
    let braceDepth = 0;
    let loopDepth = 0;
    const loopBraceLevels: number[] = [];
    let pendingBracelessLoops = 0;
    let awaitingOpenBraceForLoop = false;

    for (const line of lines) {
      const t = line.trim();
      if (!t) continue;

      const openBraces = (t.match(/{/g) || []).length;
      const closeBraces = (t.match(/}/g) || []).length;

      // If previous line was a loop without '{' and this line opens '{' (Allman style)
      if (awaitingOpenBraceForLoop) {
        if (t.startsWith('{')) {
          loopDepth++;
          maxNest = Math.max(maxNest, loopDepth);
          loopBraceLevels.push(braceDepth);
          awaitingOpenBraceForLoop = false;
        } else {
          // Single-statement braceless loop body
          pendingBracelessLoops++;
          awaitingOpenBraceForLoop = false;
        }
      }

      for (let i = 0; i < closeBraces; i++) {
        braceDepth--;
        if (loopBraceLevels.length > 0 && braceDepth <= loopBraceLevels[loopBraceLevels.length - 1]) {
          loopBraceLevels.pop();
          loopDepth--;
        }
      }

      const isLoop = /\b(for|while)\s*\(/.test(t) && !/^\s*}\s*while\s*\(/.test(t);
      if (isLoop) {
        if (openBraces > 0) {
          loopDepth += 1 + pendingBracelessLoops;
          maxNest = Math.max(maxNest, loopDepth);
          loopBraceLevels.push(braceDepth);
          loopDepth -= pendingBracelessLoops;
          pendingBracelessLoops = 0;
        } else if (t.endsWith(';')) {
          // Single-line loop like `for (...);`
          maxNest = Math.max(maxNest, loopDepth + pendingBracelessLoops + 1);
          pendingBracelessLoops = 0;
        } else {
          // Could be Allman style `{` on next line, or braceless nested loop
          maxNest = Math.max(maxNest, loopDepth + pendingBracelessLoops + 1);
          awaitingOpenBraceForLoop = true;
        }
      } else if (pendingBracelessLoops > 0 && !t.startsWith('{')) {
        // Consumed the single statement of braceless loop(s)
        pendingBracelessLoops = 0;
      }

      braceDepth += openBraces;
    }
  }

  return maxNest;
}
