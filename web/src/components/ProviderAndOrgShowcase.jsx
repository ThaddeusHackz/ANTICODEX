import React from 'react';

const PROVIDER_MARKS = [
  { name: 'NVIDIA NIM', logo: '/logos/nvidia.svg' },
  { name: 'OpenAI', logo: '/logos/openai.svg' },
  { name: 'Anthropic', logo: '/logos/anthropic.svg' },
  { name: 'Gemini', logo: '/logos/googlegemini.svg' },
  { name: 'Grok', logo: '/orgs/xai-grok.svg' },
  { name: 'DeepSeek', logo: '/logos/deepseek.svg' },
  { name: 'Kimi', logo: '/logos/moonshotai.svg' },
  { name: 'Qwen', logo: '/logos/qwen.svg' },
  { name: 'Groq', logo: '/orgs/groq.svg' },
  { name: 'Mistral', logo: '/logos/mistralai.svg' },
  { name: 'Meta Llama', logo: '/logos/meta.svg' },
  { name: 'OpenRouter', logo: '/logos/openrouter.svg' },
  { name: 'Perplexity', logo: '/logos/perplexity.svg' },
  { name: 'Numes AI', logo: '/orgs/numes.svg' },
  { name: 'MiniMax', logo: '/logos/minimax.svg' },
  { name: 'Hugging Face', logo: '/logos/huggingface.svg' },
  { name: 'Infron AI', logo: '/orgs/infron.svg' },
  { name: 'Cloudflare AI', logo: '/logos/cloudflare.svg' }
];

const TTECH_ORGS = [
  { name: 'University of Ghana', sub: 'Department of Computer Science · Legon, Accra', crest: '/orgs/ug-dcs.svg' },
  { name: 'University of Leeds', sub: 'Academic & Research Engagement · United Kingdom', crest: '/orgs/leeds.svg' },
  { name: 'PrimeReach Marketing Co. GH', sub: 'Brand & Digital Engagement · Accra, Ghana', crest: '/orgs/primereach.svg' },
  { name: 'Dr. PBs Company', sub: 'Industry Partner Engagement · TTECHNOLOGIES Network', crest: '/orgs/drpbs.svg' },
  { name: 'TTECHNOLOGIES', sub: 'Created by Thaddeus Tagoe · UK & Ghana', crest: '/orgs/ttechnologies.svg' }
];

export default function ProviderAndOrgShowcase() {
  return (
    <>
      <section className="lp-prov-section" aria-label="Supported AI providers with official logos">
        <div className="lp-wrap">
          <p className="lp-prov-label">Official Provider Marks · 28 Endpoints + Any OpenAI / Anthropic Compatible Gateway</p>
          <div className="lp-prov-grid">
            {PROVIDER_MARKS.map((p) => (
              <div className="lp-prov-pill" key={p.name}>
                <span className="lp-prov-icon"><img src={p.logo} alt={`${p.name} logo`} width="18" height="18" loading="lazy" /></span>
                <span>{p.name}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-wrap lp-orgs-section" aria-label="TTECHNOLOGIES ecosystem and institutional network">
        <div className="lp-orgs-head">
          <div>
            <p className="lp-kicker">TTECHNOLOGIES Network</p>
            <h2 style={{ margin: '4px 0 0', fontSize: 'clamp(22px, 3vw, 30px)', letterSpacing: '-0.025em' }}>Academic &amp; Industry Connections</h2>
          </div>
          <p className="lp-note" style={{ margin: 0 }}>Created by <b>Thaddeus Tagoe (TTECHNOLOGIES)</b> across academic and enterprise touchpoints in Ghana and the UK.</p>
        </div>
        <div className="lp-orgs-grid">
          {TTECH_ORGS.map((org) => (
            <div className="lp-org-card" key={org.name}>
              <div className="lp-org-crest"><img src={org.crest} alt={`${org.name} emblem`} width="48" height="48" loading="lazy" /></div>
              <div className="lp-org-meta"><b>{org.name}</b><span>{org.sub}</span></div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
