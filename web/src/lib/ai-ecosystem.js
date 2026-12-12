// Complete 9-Domain AI Capabilities Ecosystem for ANTICODEX
export const AI_ECOSYSTEM_DOMAINS = [
  {
    id: 'text-writing', number: '01', title: 'Text & Writing Generation',
    summary: 'Reasoning assistants, marketing & SEO copy, technical literature reviews, and idiomatic localization.',
    capabilities: [
      { name: 'Conversational Assistants', detail: 'General-purpose reasoning, brainstorming, and grounded Q&A across 28+ endpoints.' },
      { name: 'Copywriting & Marketing', detail: 'Ad copy, SEO articles, landing pages, and lifecycle email sequences.' },
      { name: 'Academic & Technical Writing', detail: 'Literature reviews, structured citations, RFCs, and precision style editing.' },
      { name: 'Translation & Localization', detail: 'Context-aware translation preserving idioms, register, and cultural tone.' }
    ],
    tools: ['web_search_tavily', 'news_search_global', 'infron_inference'], mcps: ['Composio', 'Context7', 'WordPress'], route: '/',
    presetPrompt: 'Research the latest technical developments via live search, cross-check 5 sources, and draft an executive briefing with citations.'
  },
  {
    id: 'visual-design', number: '02', title: 'Visual & Design Generation',
    summary: 'Flux text-to-image, Unsplash art direction, UI/UX layout systems, and 3D spatial asset briefs.',
    capabilities: [
      { name: 'Text-to-Image & Image-to-Image', detail: 'Photorealistic art, brand marks, illustrations, and mockups via Cloudflare Flux.' },
      { name: 'Image Editing & Upscaling', detail: 'Background cleanup, inpainting, outpainting, and resolution pipelines.' },
      { name: 'UI/UX & Graphic Design', detail: 'Design token systems, slide decks, Figma specs, and architecture diagrams.' },
      { name: '3D Asset & Spatial Generation', detail: 'Mesh blueprints, PBR materials, and spatial environments for games and XR.' }
    ],
    tools: ['image_generate_flux', 'stock_images_unsplash'], mcps: ['Figma', 'Cloudflare', 'Roboflow'], route: '/images',
    presetPrompt: 'Design a Liquid Glass visual direction with typography scale, color tokens, Unsplash references, and a Cloudflare Flux hero visual.'
  },
  {
    id: 'video-animation', number: '03', title: 'Video & Animation',
    summary: 'MiniMax Hailuo text-to-video, digital presenters, auto-repurposing workflows, and YouTube research.',
    capabilities: [
      { name: 'Text-to-Video & Image-to-Video', detail: 'Cinematic clips, B-roll sequences, and camera-directed motion via Hailuo.' },
      { name: 'AI Avatars & Digital Twins', detail: 'Scripted presenter pipelines with synchronized voice and expression cues.' },
      { name: 'Video Editing & Repurposing', detail: 'Podcast clipping into vertical shorts, silence trimming, and auto-captioning.' },
      { name: 'Motion Capture & Animation', detail: 'Storyboard-to-rigged 3D motion pipelines and timing sheets.' }
    ],
    tools: ['video_search_youtube'], mcps: ['Mux', 'Cloudflare R2'], route: '/video',
    presetPrompt: 'Search trending reference videos on YouTube, analyze pacing and hooks, and produce a shot-by-shot MiniMax Hailuo video script.'
  },
  {
    id: 'audio-voice', number: '04', title: 'Audio, Voice & Music',
    summary: 'ElevenLabs expressive TTS, OpenAI Whisper transcription, SFX direction, and studio voice workflows.',
    capabilities: [
      { name: 'Text-to-Speech & Voice Cloning', detail: 'Expressive multilingual voiceovers powered directly by ElevenLabs TTS.' },
      { name: 'Music & Sound Effects (SFX)', detail: 'Instrumental loops, background cues, and foley design specifications.' },
      { name: 'Speech-to-Text & Transcription', detail: 'Real-time meeting notes, Whisper STT transcripts, and speaker attribution.' },
      { name: 'Audio Enhancement', detail: 'Stem separation workflows, denoising, and broadcast loudness prep.' }
    ],
    tools: ['voice_tts_elevenlabs', 'voice_list_elevenlabs', 'audio_transcribe_whisper'], mcps: ['Mux', 'Composio'], route: '/',
    presetPrompt: 'Draft a 45-second launch voiceover script and synthesize expressive audio via ElevenLabs TTS.'
  },
  {
    id: 'autonomous-agents', number: '05', title: 'Autonomous Agents & Workflow Automation',
    summary: 'Computer-use agents, browser automation, no-code 1,500+ app connectors, and deep research loops.',
    capabilities: [
      { name: 'Browser & Computer-Use Agents', detail: 'Desktop and browser automation that navigates, clicks, verifies, and reports.' },
      { name: 'No-Code Workflow Builders', detail: 'Event-driven triggers linking email, databases, docs, and APIs via Composio MCP.' },
      { name: 'Deep Research Agents', detail: 'Multi-step web browsing, source cross-referencing, and structured report synthesis.' }
    ],
    tools: ['web_search_tavily', 'news_search_global'], mcps: ['Composio', 'Cloudflare Browser Rendering', 'Linear', 'GitHub'], route: '/agent',
    presetPrompt: 'Run a deep multi-source research plan via Tavily, organize findings into a task checklist, and output a structured decision memo.'
  },
  {
    id: 'data-bi', number: '06', title: 'Data, Analytics & Business Intelligence',
    summary: 'Conversational SQL/CSV analysis, FRED macro forecasting, telemetry dashboards, and document OCR.',
    capabilities: [
      { name: 'Conversational Data Analysis', detail: 'Query CSVs, spreadsheets, and SQL databases in plain English with charts.' },
      { name: 'Predictive Analytics & Forecasting', detail: 'Time-series macro analysis via FRED, churn modeling, and demand projections.' },
      { name: 'Document Processing (OCR & Extraction)', detail: 'Structured extraction from invoices, PDFs, contracts, and receipts.' }
    ],
    tools: ['macro_series_fred', 'energy_data_eia'], mcps: ['Supabase', 'PostHog', 'Upstash'], route: '/agent',
    presetPrompt: 'Pull latest CPIAUCSL, UNRATE, and FEDFUNDS series from FRED and produce an executive analytics summary.'
  },
  {
    id: 'support-sales-hr', number: '07', title: 'Customer Support, Sales & HR',
    summary: 'RAG support desks, prospect research & personalized outreach, and recruiting pipelines.',
    capabilities: [
      { name: 'Customer Service Agents', detail: 'Knowledge-grounded RAG responders that triage tickets with strict citations.' },
      { name: 'Sales & Lead Generation', detail: 'Automated prospect dossiers, tailored outreach drafts, and call coaching.' },
      { name: 'Recruiting & HR', detail: 'Structured resume rubrics, candidate outreach, and interview scorecards.' }
    ],
    tools: ['web_search_tavily', 'news_search_global'], mcps: ['Resend', 'Composio', 'Google Drive', 'Linear'], route: '/agent',
    presetPrompt: 'Build a prospect research dossier using live web + news search and draft a tailored 3-touch outreach sequence.'
  },
  {
    id: 'dev-infra', number: '08', title: 'Developer Infrastructure & Model Hubs',
    summary: 'Multi-model routing with automatic failover, R2 object storage, RAG/vector hubs, and observability.',
    capabilities: [
      { name: 'Model Routers & API Aggregators', detail: 'Unified switching across OpenAI, Groq (primary+fallback), OpenRouter, NIM, Gemini, and Infron.' },
      { name: 'Vector Databases & RAG Platforms', detail: 'Chunking, retrieval, and persistent workspace memory via Upstash & Supabase.' },
      { name: 'Evaluation, Observability & Guardrails', detail: 'Model health telemetry, latency tracking, Sentry tracing, and egress policies.' },
      { name: 'Fine-Tuning & Synthetic Data', detail: 'Dataset curation and model hub workflows via Hugging Face MCP.' }
    ],
    tools: ['cloud_r2_status', 'infron_inference'], mcps: ['Sentry', 'Upstash', 'Hugging Face', 'Vercel', 'Render', 'Cloudflare'], route: '/health',
    presetPrompt: 'Audit model health, verify Cloudflare R2 storage, and design a resilient primary-to-fallback inference routing policy.'
  },
  {
    id: 'industry-science', number: '09', title: 'Specialized Industry & Scientific AI',
    summary: 'Live finance, energy, aviation, maritime, wildfire satellite telemetry, conflict intel, legal, & health.',
    capabilities: [
      { name: 'Finance & Trading', detail: 'Live equity/crypto quotes and market news via Finnhub + macro context from FRED.' },
      { name: 'Geospatial, Weather & Earth Science', detail: 'NASA FIRMS fires, OpenSky aircraft, AISStream vessels, OpenWeather, Windy, EIA.' },
      { name: 'Education, Legal & Healthcare', detail: 'Socratic tutoring, contract clause risk review, clinical notes, and compliance.' },
      { name: 'Cybersecurity & Geopolitical Risk', detail: 'ACLED event monitoring, log anomaly analysis, and vulnerability triage.' }
    ],
    tools: ['finance_quote_finnhub', 'finance_news_finnhub', 'weather_current_openweather', 'weather_point_windy', 'flights_live_opensky', 'fires_satellite_nasa_firms', 'maritime_vessels_aisstream', 'conflict_events_acled', 'energy_data_eia'],
    mcps: ['Supabase', 'Cloudflare', 'Composio'], route: '/agent',
    presetPrompt: 'Compile a live global intelligence brief combining Finnhub market quotes, OpenWeather, NASA FIRMS fire hotspots, and ACLED events.'
  }
];
