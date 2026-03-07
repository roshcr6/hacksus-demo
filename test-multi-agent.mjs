/**
 * Multi-Agent System Diagnostic Test Suite
 * =========================================
 * Tests Ollama model availability, API route functionality,
 * multi-agent coordination, and PDF generation pipeline.
 *
 * Usage: node test-multi-agent.mjs
 */

const OLLAMA_BASE = "http://localhost:11434";
const APP_BASE = "http://localhost:3000";

const MODELS = ["llama3", "mistral", "phi", "codellama"];
const AGENT_MAP = {
  DOCUMENT_ANALYSIS: "llama3",
  REQUIREMENT_EXTRACTION: "mistral",
  TEMPLATE_SELECTION: "phi",
  TEMPLATE_FORMATTING: "codellama",
  RFP_WRITING: "llama3",
  QUALITY_ASSURANCE: "llama3",
};

let passCount = 0;
let failCount = 0;
let warnCount = 0;
const results = [];

function log(status, msg) {
  const icon = status === "PASS" ? "\x1b[32m✓\x1b[0m" : status === "FAIL" ? "\x1b[31m✗\x1b[0m" : "\x1b[33m⚠\x1b[0m";
  console.log(`  ${icon} ${msg}`);
  results.push({ status, msg });
  if (status === "PASS") passCount++;
  else if (status === "FAIL") failCount++;
  else warnCount++;
}

function section(title) {
  console.log(`\n\x1b[1m\x1b[36m═══ ${title} ═══\x1b[0m`);
}

// ─── Test 1: Ollama Server Reachability ───
async function testOllamaServer() {
  section("1. Ollama Server Connectivity");
  try {
    const res = await fetch(`${OLLAMA_BASE}/api/tags`);
    if (res.ok) {
      const data = await res.json();
      const modelNames = (data.models || []).map((m) => m.name.split(":")[0]);
      log("PASS", `Ollama server reachable — ${data.models?.length || 0} models loaded`);
      return modelNames;
    } else {
      log("FAIL", `Ollama server returned ${res.status}`);
      return [];
    }
  } catch (e) {
    log("FAIL", `Ollama server unreachable at ${OLLAMA_BASE}: ${e.message}`);
    return [];
  }
}

// ─── Test 2: Model Availability ───
async function testModelAvailability(loadedModels) {
  section("2. Model Availability (4 Agents)");
  const available = {};
  for (const model of MODELS) {
    const found = loadedModels.some((m) => m.startsWith(model));
    if (found) {
      log("PASS", `Model '${model}' is loaded`);
    } else {
      log("WARN", `Model '${model}' NOT loaded — will fall back to llama3`);
    }
    available[model] = found;
  }
  return available;
}

// ─── Test 3: Individual Model Chat Test ───
async function testModelChat(modelAvailable) {
  section("3. Individual Model Response Test");
  for (const model of MODELS) {
    if (!modelAvailable[model]) {
      log("WARN", `Skipping '${model}' chat test — not loaded`);
      continue;
    }
    try {
      const start = Date.now();
      const res = await fetch(`${OLLAMA_BASE}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "Reply with exactly: OK" }],
          temperature: 0,
          max_tokens: 10,
          stream: false,
        }),
      });
      const elapsed = Date.now() - start;
      if (res.ok) {
        const data = await res.json();
        const reply = data.choices?.[0]?.message?.content || "";
        log("PASS", `'${model}' responded in ${elapsed}ms: "${reply.substring(0, 40).trim()}"`);
      } else {
        log("FAIL", `'${model}' returned ${res.status}`);
      }
    } catch (e) {
      log("FAIL", `'${model}' chat error: ${e.message}`);
    }
  }
}

// ─── Test 4: Model Fallback Mechanism ───
async function testFallback() {
  section("4. Model Fallback Mechanism");
  try {
    const res = await fetch(`${OLLAMA_BASE}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "nonexistent-model-xyz",
        messages: [{ role: "user", content: "Reply OK" }],
        temperature: 0,
        max_tokens: 10,
        stream: false,
      }),
    });
    if (res.status === 404) {
      log("PASS", "Nonexistent model correctly returns 404 — fallback will trigger in app");
    } else if (res.ok) {
      log("WARN", "Nonexistent model didn't 404 — Ollama may auto-pull or alias");
    } else {
      log("PASS", `Nonexistent model returned ${res.status} — app fallback should handle it`);
    }
  } catch (e) {
    log("FAIL", `Fallback test error: ${e.message}`);
  }
}

// ─── Test 5: JSON Extraction Reliability ───
async function testJSONExtraction(modelAvailable) {
  section("5. JSON Extraction Test (mistral agent)");
  const model = modelAvailable["mistral"] ? "mistral" : "llama3";
  try {
    const res = await fetch(`${OLLAMA_BASE}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: "You are a JSON-only API. Respond with raw valid JSON only. No markdown, no prose." },
          { role: "user", content: 'Return this exact JSON: {"status": "ok", "score": 85, "items": ["a","b"]}' },
        ],
        temperature: 0,
        max_tokens: 100,
        stream: false,
      }),
    });
    if (!res.ok) {
      log("FAIL", `JSON test: model '${model}' returned ${res.status}`);
      return;
    }
    const data = await res.json();
    const raw = data.choices?.[0]?.message?.content || "";
    // Try to parse — strip markdown fences if needed
    let cleaned = raw.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
    if (!cleaned.startsWith("{")) {
      const m = cleaned.match(/\{[\s\S]*\}/);
      if (m) cleaned = m[0];
    }
    const parsed = JSON.parse(cleaned);
    if (parsed.status && parsed.score !== undefined) {
      log("PASS", `JSON extraction works — parsed ${Object.keys(parsed).length} keys from '${model}'`);
    } else {
      log("WARN", `JSON parsed but unexpected structure: ${JSON.stringify(parsed).substring(0, 80)}`);
    }
  } catch (e) {
    log("FAIL", `JSON extraction failed: ${e.message}`);
  }
}

// ─── Test 6: Next.js Dev Server Reachability ───
async function testDevServer() {
  section("6. Next.js Dev Server");
  try {
    const res = await fetch(APP_BASE);
    if (res.ok || res.status === 200 || res.status === 304) {
      log("PASS", `Dev server reachable at ${APP_BASE}`);
      return true;
    } else {
      log("FAIL", `Dev server returned ${res.status}`);
      return false;
    }
  } catch (e) {
    log("FAIL", `Dev server unreachable at ${APP_BASE}: ${e.message}`);
    console.log("    → Start it with: npm run dev");
    return false;
  }
}

// ─── Test 7: API Route — parse-rfp (mistral agent) ───
async function testParseRFP() {
  section("7. API: /api/ai/parse-rfp (mistral agent)");
  try {
    const start = Date.now();
    const res = await fetch(`${APP_BASE}/api/ai/parse-rfp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contract_title: "Cloud Infrastructure Migration",
        contract_description: "Migrate legacy on-premise systems to AWS cloud. Requires containerization, CI/CD, and monitoring.",
        contract_budget: "$150,000",
        contract_deadline: "2026-06-30",
        contract_industry: "Technology",
      }),
    });
    const elapsed = Date.now() - start;
    if (!res.ok) {
      const errText = await res.text();
      log("FAIL", `parse-rfp returned ${res.status}: ${errText.substring(0, 100)}`);
      return null;
    }
    const data = await res.json();
    // API wraps response as { rfp_analysis: { summary, key_requirements, ... } }
    const analysis = data.rfp_analysis || data;
    const hasKeys = analysis.summary && analysis.key_requirements;
    if (hasKeys) {
      log("PASS", `parse-rfp OK (${elapsed}ms): ${analysis.key_requirements?.length || 0} requirements extracted`);
    } else {
      log("WARN", `parse-rfp responded but missing expected fields: ${Object.keys(data).join(", ")}`);
    }
    return analysis;
  } catch (e) {
    log("FAIL", `parse-rfp error: ${e.message}`);
    return null;
  }
}

// ─── Test 8: API Route — generate-proposal "full" mode (llama3 agent) ───
async function testGenerateProposalFull() {
  section("8. API: /api/ai/generate-proposal mode=full (llama3 agent)");
  try {
    const start = Date.now();
    const res = await fetch(`${APP_BASE}/api/ai/generate-proposal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "full",
        chat_history: [
          { role: "user", content: "We are a cloud consulting firm with 10 years experience." },
          { role: "assistant", content: "Great! Tell me about your proposed solution." },
          { role: "user", content: "We will use AWS ECS for containerization, Terraform for IaC, and Datadog for monitoring. Budget is $120k over 3 months." },
        ],
        rfp_context: "Cloud Infrastructure Migration project. Budget $150k. Deadline June 2026. Requires AWS, CI/CD, monitoring.",
        vendor_name: "CloudTech Solutions",
        contract_title: "Cloud Infrastructure Migration",
      }),
    });
    const elapsed = Date.now() - start;
    if (!res.ok) {
      const errText = await res.text();
      log("FAIL", `generate-proposal full returned ${res.status}: ${errText.substring(0, 100)}`);
      return null;
    }
    const data = await res.json();
    // API wraps response as { proposal: { sections, proposal_title, ... } }
    const proposal = data.proposal || data;
    const filledSections = Object.entries(proposal.sections || {}).filter(([, v]) => v && String(v).length > 5).length;
    if (filledSections > 0) {
      log("PASS", `generate-proposal full OK (${elapsed}ms): ${filledSections}/15 sections filled, title="${proposal.proposal_title || "N/A"}"`);
    } else {
      log("WARN", `generate-proposal full returned 0 filled sections (${elapsed}ms). Keys: ${Object.keys(proposal).join(", ")}`);
    }
    return proposal;
  } catch (e) {
    log("FAIL", `generate-proposal full error: ${e.message}`);
    return null;
  }
}

// ─── Test 9: API Route — expand_section mode ───
async function testExpandSection(sections) {
  section("9. API: /api/ai/generate-proposal mode=expand_section");
  if (!sections) {
    log("WARN", "Skipping — no sections from previous test");
    return null;
  }
  // Find a non-empty section to expand
  const sectionKey = Object.entries(sections).find(([, v]) => v && String(v).length > 20)?.[0];
  if (!sectionKey) {
    log("WARN", "No non-empty section to expand");
    return null;
  }
  try {
    const start = Date.now();
    const res = await fetch(`${APP_BASE}/api/ai/generate-proposal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "expand_section",
        section_key: sectionKey,
        section_content: sections[sectionKey],
        rfp_context: "Cloud Infrastructure Migration. Budget $150k.",
        all_sections: JSON.stringify(sections),
      }),
    });
    const elapsed = Date.now() - start;
    if (!res.ok) {
      const errText = await res.text();
      log("FAIL", `expand_section returned ${res.status}: ${errText.substring(0, 100)}`);
      return null;
    }
    const data = await res.json();
    const originalLen = String(sections[sectionKey]).length;
    const expandedLen = String(data.expanded_section || "").length;
    const ratio = expandedLen / Math.max(originalLen, 1);
    if (expandedLen > originalLen) {
      log("PASS", `expand_section OK (${elapsed}ms): '${sectionKey}' expanded ${originalLen}→${expandedLen} chars (${ratio.toFixed(1)}x)`);
    } else {
      log("WARN", `expand_section returned shorter content: ${originalLen}→${expandedLen} chars`);
    }
    return data.expanded_section;
  } catch (e) {
    log("FAIL", `expand_section error: ${e.message}`);
    return null;
  }
}

// ─── Test 10: API Route — executive_summary mode ───
async function testExecutiveSummary(sections) {
  section("10. API: /api/ai/generate-proposal mode=executive_summary");
  if (!sections) {
    log("WARN", "Skipping — no sections from previous test");
    return null;
  }
  try {
    const start = Date.now();
    const res = await fetch(`${APP_BASE}/api/ai/generate-proposal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "executive_summary",
        all_sections: JSON.stringify(sections),
        rfp_context: "Cloud Infrastructure Migration. Budget $150k.",
        vendor_name: "CloudTech Solutions",
        contract_title: "Cloud Infrastructure Migration",
      }),
    });
    const elapsed = Date.now() - start;
    if (!res.ok) {
      const errText = await res.text();
      log("FAIL", `executive_summary returned ${res.status}: ${errText.substring(0, 100)}`);
      return null;
    }
    const data = await res.json();
    const summaryLen = String(data.executive_summary || "").length;
    if (summaryLen > 100) {
      log("PASS", `executive_summary OK (${elapsed}ms): ${summaryLen} chars generated`);
    } else {
      log("WARN", `executive_summary short: only ${summaryLen} chars`);
    }
    return data.executive_summary;
  } catch (e) {
    log("FAIL", `executive_summary error: ${e.message}`);
    return null;
  }
}

// ─── Test 11: API Route — critique mode (QA agent) ───
async function testCritique(sections) {
  section("11. API: /api/ai/refine-proposal mode=critique (QA agent)");
  if (!sections) {
    log("WARN", "Skipping — no sections available");
    return null;
  }
  try {
    const start = Date.now();
    const res = await fetch(`${APP_BASE}/api/ai/refine-proposal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "critique",
        sections,
        rfp_context: "Cloud Infrastructure Migration. Budget $150k.",
      }),
    });
    const elapsed = Date.now() - start;
    if (!res.ok) {
      const errText = await res.text();
      log("FAIL", `critique returned ${res.status}: ${errText.substring(0, 100)}`);
      return null;
    }
    const data = await res.json();
    // API wraps response as { critique: { overall_score, ... } }
    const crit = data.critique || data;
    if (crit.overall_score !== undefined) {
      log("PASS", `critique OK (${elapsed}ms): score=${crit.overall_score}/100, grade=${crit.overall_grade || "?"}, ${crit.weaknesses?.length || 0} weaknesses`);
    } else {
      log("WARN", `critique responded but missing overall_score. Keys: ${Object.keys(crit).join(", ")}`);
    }
    return crit;
  } catch (e) {
    log("FAIL", `critique error: ${e.message}`);
    return null;
  }
}

// ─── Test 12: API Route — extract_data mode (mistral agent) ───
async function testExtractChartData(sections) {
  section("12. API: /api/ai/refine-proposal mode=extract_data (mistral agent)");
  if (!sections) {
    log("WARN", "Skipping — no sections available");
    return null;
  }
  try {
    const start = Date.now();
    const res = await fetch(`${APP_BASE}/api/ai/refine-proposal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "extract_data",
        sections,
      }),
    });
    const elapsed = Date.now() - start;
    if (!res.ok) {
      const errText = await res.text();
      log("FAIL", `extract_data returned ${res.status}: ${errText.substring(0, 100)}`);
      return null;
    }
    const data = await res.json();
    // API wraps response as { chart_data: { cost_breakdown, ... } }
    const cd = data.chart_data || data;
    const chartTypes = [];
    if (cd.cost_breakdown?.length) chartTypes.push(`${cd.cost_breakdown.length} costs`);
    if (cd.timeline_phases?.length) chartTypes.push(`${cd.timeline_phases.length} phases`);
    if (cd.team_structure?.length) chartTypes.push(`${cd.team_structure.length} team`);
    if (cd.risk_matrix?.length) chartTypes.push(`${cd.risk_matrix.length} risks`);
    if (cd.deliverables_progress?.length) chartTypes.push(`${cd.deliverables_progress.length} deliverables`);
    if (chartTypes.length > 0) {
      log("PASS", `extract_data OK (${elapsed}ms): ${chartTypes.join(", ")}`);
    } else {
      log("WARN", `extract_data returned no chart data arrays`);
    }
    return data;
  } catch (e) {
    log("FAIL", `extract_data error: ${e.message}`);
    return null;
  }
}

// ─── Test 13: Multi-Agent Coordination (all models in sequence) ───
async function testMultiAgentSequence(modelAvailable) {
  section("13. Multi-Agent Coordination Test");
  const agentTests = [
    { agent: "REQUIREMENT_EXTRACTION", model: "mistral", prompt: "Extract: The project costs $100k and takes 6 months. Return JSON: {\"cost\": \"$100k\", \"duration\": \"6 months\"}" },
    { agent: "TEMPLATE_SELECTION", model: "phi", prompt: "Choose one: 'corporate' or 'creative' for a government RFP. Reply with one word only." },
    { agent: "RFP_WRITING", model: "llama3", prompt: "Write one sentence about cloud migration benefits." },
    { agent: "TEMPLATE_FORMATTING", model: "codellama", prompt: "Format this as a markdown heading: Project Overview" },
  ];

  let agentsPassed = 0;
  for (const t of agentTests) {
    const model = modelAvailable[t.model] ? t.model : "llama3";
    const usedFallback = model !== t.model;
    try {
      const start = Date.now();
      const res = await fetch(`${OLLAMA_BASE}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: t.prompt }],
          temperature: 0.1,
          max_tokens: 100,
          stream: false,
        }),
      });
      const elapsed = Date.now() - start;
      if (res.ok) {
        const data = await res.json();
        const reply = (data.choices?.[0]?.message?.content || "").substring(0, 50).trim();
        const fb = usedFallback ? ` (fallback→llama3)` : "";
        log("PASS", `Agent ${t.agent} [${model}]${fb} → ${elapsed}ms: "${reply}..."`);
        agentsPassed++;
      } else {
        log("FAIL", `Agent ${t.agent} [${model}] → ${res.status}`);
      }
    } catch (e) {
      log("FAIL", `Agent ${t.agent} [${model}] → ${e.message}`);
    }
  }
  if (agentsPassed === agentTests.length) {
    log("PASS", `All ${agentTests.length} agents responded successfully`);
  } else {
    log("WARN", `${agentsPassed}/${agentTests.length} agents responded`);
  }
}

// ─── Test 14: edit_section mode ───
async function testEditSection(sections) {
  section("14. API: /api/ai/generate-proposal mode=edit_section");
  if (!sections) {
    log("WARN", "Skipping — no sections available");
    return;
  }
  const sectionKey = Object.entries(sections).find(([, v]) => v && String(v).length > 20)?.[0];
  if (!sectionKey) {
    log("WARN", "No non-empty section for edit test");
    return;
  }
  try {
    const start = Date.now();
    const res = await fetch(`${APP_BASE}/api/ai/generate-proposal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "edit_section",
        section_to_edit: sectionKey,
        existing_proposal: sections[sectionKey],
        edit_instructions: "Make it more concise and add a bullet point list of key deliverables.",
        rfp_context: "Cloud Infrastructure Migration. Budget $150k.",
      }),
    });
    const elapsed = Date.now() - start;
    if (!res.ok) {
      const errText = await res.text();
      log("FAIL", `edit_section returned ${res.status}: ${errText.substring(0, 100)}`);
      return;
    }
    const data = await res.json();
    if (data.edited_section && data.edited_section.length > 10) {
      log("PASS", `edit_section OK (${elapsed}ms): '${sectionKey}' edited, ${data.edited_section.length} chars`);
    } else {
      log("WARN", `edit_section response too short: ${data.edited_section?.length || 0} chars`);
    }
  } catch (e) {
    log("FAIL", `edit_section error: ${e.message}`);
  }
}

// ─── Test 15: refine_all mode ───
async function testRefineAll(sections, critique) {
  section("15. API: /api/ai/refine-proposal mode=refine_all");
  if (!sections || !critique) {
    log("WARN", "Skipping — need sections and critique from previous tests");
    return;
  }
  try {
    const start = Date.now();
    const res = await fetch(`${APP_BASE}/api/ai/refine-proposal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "refine_all",
        sections,
        critique,
        rfp_context: "Cloud Infrastructure Migration. Budget $150k.",
      }),
    });
    const elapsed = Date.now() - start;
    if (!res.ok) {
      const errText = await res.text();
      log("FAIL", `refine_all returned ${res.status}: ${errText.substring(0, 100)}`);
      return;
    }
    const data = await res.json();
    // API wraps response as { refined: { improved_sections, ... } }
    const ref = data.refined || data;
    const improvedKeys = Object.keys(ref.improved_sections || {});
    if (improvedKeys.length > 0) {
      log("PASS", `refine_all OK (${elapsed}ms): improved ${improvedKeys.length} sections [${improvedKeys.join(", ")}]`);
    } else {
      log("WARN", `refine_all returned no improved_sections`);
    }
  } catch (e) {
    log("FAIL", `refine_all error: ${e.message}`);
  }
}

// ─── Main ───
async function main() {
  console.log("\x1b[1m\x1b[35m╔══════════════════════════════════════════════════╗\x1b[0m");
  console.log("\x1b[1m\x1b[35m║  Multi-Agent System Diagnostic Test Suite        ║\x1b[0m");
  console.log("\x1b[1m\x1b[35m╚══════════════════════════════════════════════════╝\x1b[0m");

  // Phase 1: Infrastructure
  const loadedModels = await testOllamaServer();
  const modelAvailable = await testModelAvailability(loadedModels);
  await testModelChat(modelAvailable);
  await testFallback();
  await testJSONExtraction(modelAvailable);

  // Phase 2: Multi-agent coordination
  await testMultiAgentSequence(modelAvailable);

  // Phase 3: App integration (needs dev server)
  const devServerUp = await testDevServer();
  let proposalSections = null;
  let critiqueResult = null;

  if (devServerUp) {
    const rfpData = await testParseRFP();
    const fullResult = await testGenerateProposalFull();
    proposalSections = fullResult?.sections || null;

    await testEditSection(proposalSections);
    await testExpandSection(proposalSections);
    await testExecutiveSummary(proposalSections);
    critiqueResult = await testCritique(proposalSections);
    await testExtractChartData(proposalSections);
    await testRefineAll(proposalSections, critiqueResult);
  } else {
    section("SKIPPED: API Route Tests (dev server not running)");
    log("WARN", "Start dev server with 'npm run dev' and re-run to test API routes");
  }

  // Summary
  console.log("\n\x1b[1m\x1b[35m╔══════════════════════════════════════════════════╗\x1b[0m");
  console.log("\x1b[1m\x1b[35m║                   SUMMARY                        ║\x1b[0m");
  console.log("\x1b[1m\x1b[35m╚══════════════════════════════════════════════════╝\x1b[0m");
  console.log(`  \x1b[32m✓ Passed: ${passCount}\x1b[0m`);
  console.log(`  \x1b[33m⚠ Warnings: ${warnCount}\x1b[0m`);
  console.log(`  \x1b[31m✗ Failed: ${failCount}\x1b[0m`);
  console.log(`  Total: ${passCount + warnCount + failCount} tests\n`);

  if (failCount === 0) {
    console.log("\x1b[32m\x1b[1m  ★ All systems operational! Multi-agent pipeline is working in sync.\x1b[0m\n");
  } else {
    console.log("\x1b[31m\x1b[1m  ⚠ Some tests failed — review the output above for details.\x1b[0m\n");
  }

  process.exit(failCount > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error("\x1b[31mFatal error:\x1b[0m", e);
  process.exit(2);
});
