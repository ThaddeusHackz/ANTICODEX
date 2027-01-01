import React, { useMemo, useState } from 'react';
import { PROVIDER_DIRECTORY } from '../../../../lib/catalog.js';
import { useLandingMotion } from '../../landing-motion.jsx';

/** Only vendored, verified brand marks are used; unknown providers get a monogram. */
const MARKS = {
  nvidia: '/logos/nvidia.svg', openai: '/logos/openai.svg', anthropic: '/logos/anthropic.svg',
  google: '/logos/googlegemini.svg', xai: '/orgs/xai-grok.svg', mistral: '/logos/mistralai.svg',
  numes: '/orgs/numes.svg', deepseek: '/logos/deepseek.svg', moonshot: '/logos/moonshotai.svg',
  qwen: '/logos/qwen.svg', doubao: '/logos/bytedance.svg', minimax: '/logos/minimax.svg',
  meta: '/logos/meta.svg', openrouter: '/logos/openrouter.svg', groq: '/orgs/groq.svg',
  perplexity: '/logos/perplexity.svg', azure: '/logos/microsoftazure.svg',
  vertex: '/logos/googlecloud.svg', bedrock: '/logos/amazonwebservices.svg'
};

const CATEGORIES = ['All', 'Primary engine', 'Frontier', 'Aggregator', 'Fast inference', 'Enterprise', 'Search-native'];

export default function ProviderRouter() {
  const [selectedId, setSelectedId] = useState('nvidia');
  const [category, setCategory] = useState('All');
  const { enabled } = useLandingMotion();

  const providers = useMemo(() => (
    category === 'All' ? PROVIDER_DIRECTORY : PROVIDER_DIRECTORY.filter((p) => p.category === category)
  ), [category]);
  const active = PROVIDER_DIRECTORY.find((p) => p.id === selectedId) || PROVIDER_DIRECTORY[0];
  const mark = MARKS[active.id];
  const modelCount = Array.isArray(active.models) ? active.models.length : 0;

  return (
    <div className="lx-router">
      <div className="lx-router-filters" role="group" aria-label="Filter providers by category">
        {CATEGORIES.map((c) => (
          <button key={c} type="button" className={`lx-filter${category === c ? ' lx-active' : ''}`} onClick={() => setCategory(c)}>{c}</button>
        ))}
        <span className="lx-router-count lx-tabular">{providers.length} / 28 endpoints</span>
      </div>

      <div className="lx-router-grid">
        <div className="lx-router-list" role="tablist" aria-label="Provider endpoints">
          {providers.map((p) => (
            <button key={p.id} type="button" role="tab" aria-selected={active.id === p.id}
              className={`lx-prov-btn${active.id === p.id ? ' lx-active' : ''}`} onClick={() => setSelectedId(p.id)}>
              <span className="lx-prov-mark">
                {MARKS[p.id] ? <img src={MARKS[p.id]} alt="" width="18" height="18" loading="lazy" /> : <b>{p.name.slice(0, 2).toUpperCase()}</b>}
              </span>
              <span className="lx-prov-name">{p.name}</span>
              <span className="lx-prov-cat">{p.category}</span>
            </button>
          ))}
        </div>

        <div className="lx-router-stage" key={active.id}>
          <div className="lx-route-beam" aria-hidden="true">
            <div className="lx-route-node"><i>01</i><b>Your prompt</b><small>chat · code · agent</small></div>
            <div className="lx-route-line"><span className={enabled ? 'lx-packet' : ''} /></div>
            <div className="lx-route-node lx-route-core"><i>02</i><b>api/bridge.js</b><small>one action router</small></div>
            <div className="lx-route-line"><span className={`${enabled ? 'lx-packet' : ''} lx-packet-2`} /></div>
            <div className="lx-route-node lx-route-end"><i>03</i><b>{active.name}</b><small>{active.protocol} protocol</small></div>
          </div>

          <div className="lx-route-detail">
            <div className="lx-route-title">
              <span className="lx-route-logo">
                {mark ? <img src={mark} alt={`${active.name} logo`} width="28" height="28" /> : <b>{active.name.slice(0, 2).toUpperCase()}</b>}
              </span>
              <div>
                <h3>{active.name}</h3>
                <p>{active.note || `${active.category} endpoint · bring your own key.`}</p>
              </div>
            </div>
            <dl className="lx-route-facts">
              <div><dt>Category</dt><dd>{active.category}</dd></div>
              <div><dt>Protocol</dt><dd>{active.protocol}</dd></div>
              <div><dt>Key slot</dt><dd><code>{active.key_env}</code></dd></div>
              <div><dt>Catalog models</dt><dd className="lx-tabular">{modelCount > 0 ? `${modelCount} listed` : 'auto-discovered'}</dd></div>
            </dl>
            <p className="lx-route-foot">Keys resolve from desktop keychain → account keys → env → admin config. No secret is stored in source.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
