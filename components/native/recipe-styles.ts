// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>;
// the platform ships no stylesheet of its own, so the site's look is this
// recipe and the styles it defines. Change it freely.

export const recipeStyles = `
@font-face{font-family:"Bricolage Grotesque";src:url("/fonts/bricolage-grotesque-latin-wght-normal.woff2") format("woff2");font-weight:200 800;font-style:normal;font-display:swap}
@font-face{font-family:"Instrument Sans";src:url("/fonts/instrument-sans-latin-wght-normal.woff2") format("woff2");font-weight:400 700;font-style:normal;font-display:swap}

:root{
  --bg:#F3F6FB;
  --bg-deep:#E8EEF7;
  --surface:#FFFFFF;
  --panel:#EDF3FA;
  --text:#12243A;
  --text-soft:#344B66;
  --muted:#52677F;
  --line:#D4DEEA;
  --accent:#2477F3;
  --accent-hover:#0D67E7;
  --accent-press:#0958C8;
  --accent-ink:#FFFFFF;
  --mint:#12D99A;
  --danger:#B94F3E;
  --radius:18px;
  --radius-sm:10px;
  --shell:1200px;
  --gutter:clamp(16px,4vw,32px);
  --section:clamp(48px,6vw,84px);
  --space-1:8px; --space-2:12px; --space-3:16px; --space-4:24px; --space-5:32px; --space-6:48px;
  --font-display:"Bricolage Grotesque","Instrument Sans",system-ui,-apple-system,"Segoe UI",sans-serif;
  --font-text:"Instrument Sans",system-ui,-apple-system,"Segoe UI",sans-serif;
  --small:14px; --body:17px; --lead:19px; --h3:21px;
  --h2:clamp(27px,3vw,38px);
  --h1:clamp(38px,4.6vw,60px);
  color-scheme:light;
}

*,*::before,*::after{box-sizing:border-box}
html{background:var(--bg);-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font-family:var(--font-text);font-size:var(--body);line-height:1.6;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
img,svg,canvas,audio{max-width:100%}
h1,h2,h3,h4{font-family:var(--font-display);font-weight:650;line-height:1.1;letter-spacing:-.015em;margin:0;text-wrap:balance}
p{margin:0;text-wrap:pretty}
a{color:var(--mint);text-decoration-thickness:1px;text-underline-offset:3px}
ul,ol{margin:0;padding:0}
button{font:inherit}
:focus-visible{outline:3px solid var(--mint);outline-offset:2px}
::selection{background:var(--accent);color:var(--accent-ink)}

.shell{width:100%;max-width:var(--shell);margin-inline:auto;padding-inline:var(--gutter)}
.skip-link{position:absolute;left:16px;top:-64px;z-index:120;background:var(--accent);color:var(--accent-ink);padding:10px 16px;border-radius:10px;font-weight:600;text-decoration:none}
.skip-link:focus{top:12px}

/* ---------- buttons ---------- */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 20px;border:0;border-radius:12px;font-family:var(--font-text);font-size:15px;font-weight:600;line-height:1.2;color:var(--text);background:var(--panel);cursor:pointer;text-decoration:none;transition:background-color .15s ease,color .15s ease,transform .1s ease}
.btn:hover{background:#235243;color:var(--text)}
.btn:active{background:#173B32;transform:translateY(1px)}
.btn--primary{background:var(--accent);color:var(--accent-ink)}
.btn--primary:hover{background:var(--accent-hover);color:var(--accent-ink)}
.btn--primary:active{background:var(--accent-press);touch-action:manipulation}
.btn--primary[aria-disabled="true"]{background:var(--accent);color:var(--accent-ink);opacity:.82;cursor:not-allowed}
.btn--primary[aria-disabled="true"]:hover{background:var(--accent);color:var(--accent-ink)}
.btn--secondary{background:var(--panel);color:var(--text)}
.btn--big{min-height:54px;font-size:17px;padding:0 26px}
.btn:disabled{cursor:not-allowed;opacity:.7}
.link-quiet{display:inline-flex;align-items:center;min-height:24px;padding:4px 2px;background:none;border:0;color:var(--mint);text-decoration:underline;text-underline-offset:3px;font:inherit;font-size:15px;cursor:pointer}
.link-quiet:hover{color:#B4E4D3}

/* ---------- header ---------- */
.site-header{position:sticky;top:0;z-index:60;background:rgba(10,36,31,.94);backdrop-filter:blur(8px)}
.header-inner{display:flex;align-items:center;gap:20px;min-height:70px;max-width:var(--shell);margin-inline:auto;padding-inline:var(--gutter)}
.brand{display:inline-flex;align-items:center;gap:10px;text-decoration:none;color:var(--text);font-family:var(--font-display);font-weight:650;font-size:19px;letter-spacing:-.02em}
.brand-logo{width:30px;height:30px;display:block}
.brand-mark{width:32px;height:32px;flex:none}
.site-nav{display:flex;align-items:center;gap:6px;margin-left:14px}
.nav-link{display:inline-flex;align-items:center;min-height:44px;padding:0 12px;color:var(--muted);font-size:15px;text-decoration:none;border-radius:10px}
.nav-link:hover{color:var(--text);background:var(--surface)}
.nav-link[aria-current="page"]{color:var(--text);font-weight:600}
.header-actions{display:flex;align-items:center;gap:10px;margin-left:auto}
.signin-link{display:inline-flex;align-items:center;min-height:44px;padding:0 8px;color:var(--text-soft);font-size:15px;text-decoration:none}
.signin-link:hover{color:var(--accent)}
.menu-toggle{display:none;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 12px;background:var(--surface);color:var(--text);border:0;border-radius:10px;font-size:15px;cursor:pointer}
.menu-toggle svg{width:18px;height:18px}

/* ---------- footer ---------- */
.site-footer{background:var(--bg-deep);margin-top:var(--section);padding:clamp(40px,5vw,64px) 0 32px}
.footer-grid{display:grid;grid-template-columns:minmax(0,1.7fr) repeat(2,minmax(0,1fr));gap:clamp(28px,4vw,56px)}
.footer-brand{display:inline-flex;align-items:center;gap:10px;color:var(--text);text-decoration:none;font-family:var(--font-display);font-weight:650;font-size:19px}
.footer-note{color:var(--muted);font-size:15px;max-width:44ch;margin-top:14px}
.footer-heading{font-family:var(--font-text);font-size:14px;font-weight:600;color:var(--text-soft);margin:0 0 12px}
.footer-links{list-style:none}
.footer-links li{margin-bottom:4px}
.footer-links a{display:inline-flex;align-items:center;min-height:36px;color:var(--muted);font-size:15px;text-decoration:none}
.footer-links a:hover{color:var(--text);text-decoration:underline}
.footer-small{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center;justify-content:space-between;margin-top:40px;padding-top:22px;color:var(--muted);font-size:14px}
.footer-small a{color:var(--muted)}

/* ---------- hero / home ---------- */
.hero-band{padding-block:clamp(26px,3.4vw,46px) clamp(28px,3.2vw,44px)}
.hero-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,560px);grid-template-areas:"head tool" "foot foot";grid-template-rows:max-content max-content;gap:clamp(20px,2.6vw,40px) clamp(24px,3.6vw,44px);align-items:start}
.hero-head{grid-area:head;padding-top:6px}
.hero-tool{grid-area:tool;min-width:0}
.hero-foot{grid-area:foot}
.hero-title{font-size:var(--h1);max-width:15ch;margin:0}
.hero-wave{display:block;width:min(360px,100%);height:46px;color:var(--accent);margin:18px 0 14px}
.hero-lead{font-size:var(--lead);line-height:1.55;color:var(--text-soft);max-width:44ch}
.hero-note{margin-top:12px;color:var(--muted);font-size:15px;max-width:46ch}
.hero-actions{margin-top:22px;display:flex;align-items:center;gap:18px;flex-wrap:wrap}

.section{padding-block:calc(var(--section) * .62)}
.section--panel{background:var(--surface);padding-block:var(--section)}
.section-head{max-width:34rem}
.section h2{max-inline-size:34rem}
.section :is(p,li){max-inline-size:46rem}
.section-head h2{font-size:var(--h2)}
.section-lead{margin-top:12px;font-size:var(--lead);color:var(--muted);max-width:46rem}
.steps-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:26px 46px;margin-top:38px;list-style:none;counter-reset:step}
.step{display:grid;grid-template-columns:34px minmax(0,1fr);gap:14px;counter-increment:step;align-items:start}
.step>*{grid-column:2;min-width:0}
.step>*:first-child{grid-column:1;grid-row:1}
.step-no{font-family:var(--font-display);font-size:15px;font-weight:650;color:var(--accent);padding-top:4px}
.step h3{font-size:var(--h3);margin-bottom:6px}
.step p{color:var(--muted);font-size:16px}
.item-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:32px;list-style:none}
.item-card{background:var(--surface);border-radius:var(--radius);padding:clamp(20px,2.4vw,28px)}
.item-card h3{font-size:var(--h3);margin-bottom:8px}
.item-card p{color:var(--text-soft);font-size:16px}
.section--panel .item-card{background:var(--bg)}
.split{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);gap:clamp(28px,4vw,56px);align-items:start}
.split .item-grid{grid-template-columns:repeat(2,minmax(0,1fr));margin-top:26px}
.media-figure{margin:clamp(32px,4vw,48px) 0 0}
.media-figure img{display:block;width:100%;height:auto;border-radius:var(--radius);object-fit:cover}
figcaption{margin-top:12px;color:var(--muted);font-size:14px;max-width:72ch}
.faq-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:0;max-width:860px;justify-content:center}
.faq{list-style:none;margin-top:26px}
.faq-item{padding:18px 0}
.faq-item:first-child{padding-top:0}
.faq-item dt{font-family:var(--font-display);font-size:19px;font-weight:600;line-height:1.3}
.faq-item dd{margin:8px 0 0;color:var(--muted);font-size:16px}
.aside-note{background:var(--surface);border-radius:var(--radius);padding:24px;color:var(--text-soft);font-size:15px}
.aside-note h2,.aside-note h3{font-size:19px;margin-bottom:8px}
.aside-note p{color:var(--muted)}
.aside-note .btn{margin-top:16px}
.aside-note a{display:block;margin-top:12px;font-size:15px}

/* ---------- tool card ---------- */
.tool-card{background:var(--surface);border-radius:22px;padding:clamp(16px,2vw,22px)}
.tool-card h2,.tool-card h3{font-size:17px}
.tool-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:12px}
.tool-head .tool-title{font-family:var(--font-display);font-size:17px;font-weight:600}
.tool-head .tool-badge{font-size:14px;color:var(--muted)}
.tool-zone{position:relative;display:grid;justify-items:center;gap:10px;padding:22px 18px;border-radius:14px;background:var(--bg);border:1px dashed #5E8F7C;text-align:center;transition:border-color .15s ease,background-color .15s ease}
.tool-zone.drag-over,.tool-zone[data-drag="true"]{border-color:var(--accent);background:#0D2C26}
.tool-zone.is-ready{border-style:solid;border-color:#6B9E8A}
.vh-input{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.dz-icon{width:30px;height:30px;color:var(--mint)}
.dz-title{font-family:var(--font-display);font-size:17px;font-weight:600}
.dz-hint{color:var(--muted);font-size:14px;max-width:38ch}
.dz-choose{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 18px;border-radius:12px;background:var(--panel);color:var(--text);font-size:15px;font-weight:600;cursor:pointer;border:0}
.dz-choose:hover{background:#245244}
.voice-ready{display:grid;gap:10px;width:100%}
.voice-file{display:flex;align-items:center;gap:10px;justify-content:center;font-size:15px;color:var(--text)}
.voice-file .file-name{overflow-wrap:anywhere;font-weight:600}
.voice-file .file-meta{color:var(--muted);font-size:14px}
.record-timer{font-variant-numeric:tabular-nums;font-family:var(--font-display);font-size:26px;color:var(--accent)}
.waveform{width:100%;height:54px;display:block;color:var(--mint)}
.wave-label{font-size:13px;color:var(--muted)}
.tool-controls{display:grid;gap:12px;margin-top:14px}
.field{display:grid;gap:6px}
.field label{font-size:14px;font-weight:500;color:var(--text-soft)}
.field-hint{font-size:13.5px;color:var(--muted);line-height:1.45}
.input,.select{width:100%;min-height:44px;padding:0 12px;border-radius:10px;background:var(--bg);color:var(--text);border:1px solid #5E8F7C;font:inherit;font-size:15px}
.select{appearance:none;padding-right:38px;background-image:url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='9' viewBox='0 0 14 9'%3E%3Cpath d='M1 1l6 6 6-6' fill='none' stroke='%23A6C2B6' stroke-width='2' stroke-linecap='round'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 14px center}
.input:hover,.select:hover{border-color:#4E7F6C}
.input:focus,.select:focus{outline:3px solid var(--mint);outline-offset:2px}
textarea.input{min-height:140px;padding:12px;resize:vertical;line-height:1.5}
.tool-primary-zone{display:grid;gap:8px;margin-top:4px}
.tool-primary-zone .btn--primary{width:100%}
.tool-allowance{font-size:13.5px;color:var(--muted);text-align:center}
.tool-note{font-size:14px;color:var(--muted);margin-top:10px}
.tool-output{margin-top:14px}
.tool-more{margin-top:14px;font-size:14px;color:var(--muted)}
.tool-more summary{cursor:pointer;min-height:32px;display:inline-flex;align-items:center;color:var(--text-soft)}
.tool-more-body{display:grid;gap:14px;margin-top:12px;padding:14px;background:var(--bg);border-radius:12px}
.tool-progress{background:var(--panel);border-radius:12px;padding:16px}
.progress-track{height:10px;border-radius:999px;background:var(--bg);overflow:hidden}
.progress-fill{height:100%;background:var(--accent);border-radius:999px;transition:width .45s ease}
.stage-chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.stage-chip{font-size:13.5px;padding:5px 11px;border-radius:999px;background:var(--bg);color:var(--muted)}
.stage-chip.is-done{background:rgba(143,210,188,.14);color:var(--mint)}
.stage-chip.is-now{background:var(--accent);color:var(--accent-ink);font-weight:600}
.stage-line{margin-top:10px;font-size:14px;color:var(--text-soft)}
.tool-message{background:var(--panel);border-radius:12px;padding:16px;margin-top:12px}
.tool-message h3{font-size:17px;margin-bottom:6px}
.tool-message p{color:var(--text-soft);font-size:15px}
.tool-message--error h3{color:var(--danger)}
.tool-message--notice h3{color:var(--accent)}
.tool-result .tool-message--offer{background:#f1f5ff;border-color:#b5c7fc}
.tool-message--offer .tool-message__title{font-size:19px;margin-bottom:6px}
.tool-message--offer .tool-note strong{color:#2349be}
.tool-message--offer .tool-message__actions{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin-top:14px}
.tool-message--offer .tool-message__actions a{min-height:44px;display:inline-flex;align-items:center;justify-content:center}
@media(max-width:540px){.tool-message--offer .tool-message__actions a{width:100%}.tool-message--offer .tool-message__actions{gap:2px}}
.message-actions{margin-top:10px}
.tool-result{background:var(--panel);border-radius:14px;padding:16px;animation:result-in .32s ease-out}
.result-title h3{font-size:17px}
.result-facts{font-size:14px;color:var(--muted);margin-top:2px}
.player{display:flex;align-items:center;gap:14px;margin-top:14px}
.play-btn{width:52px;height:52px;flex:none;border-radius:50%;border:0;background:var(--accent);color:var(--accent-ink);display:grid;place-items:center;cursor:pointer;transition:background-color .15s ease,transform .1s ease}
.play-btn:hover{background:var(--accent-hover)}
.play-btn:active{transform:scale(.96)}
.play-btn[aria-pressed="true"]{background:var(--mint);color:#08251D}
.play-btn svg{width:22px;height:22px}
.result-wave{flex:1;min-width:0}
.seek-row{display:flex;align-items:center;gap:10px;margin-top:10px;font-size:13.5px;color:var(--muted);font-variant-numeric:tabular-nums}
.seek{flex:1;min-width:0;height:26px;appearance:none;background:transparent;cursor:pointer}
.seek::-webkit-slider-runnable-track{height:6px;border-radius:999px;background:#0D2C26}
.seek::-webkit-slider-thumb{appearance:none;width:18px;height:18px;margin-top:-6px;border-radius:50%;background:var(--mint)}
.seek::-moz-range-track{height:6px;border-radius:999px;background:#0D2C26}
.seek::-moz-range-thumb{width:18px;height:18px;border:0;border-radius:50%;background:var(--mint)}
.result-actions{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:12px}
.result-actions .btn{min-height:44px}
.result-actions .link-quiet{margin-left:2px}
.tool-result audio{display:none}
.demo-block{margin-top:18px;padding:16px;border:1px dashed var(--mint);border-radius:12px;display:grid;justify-items:center;gap:8px;text-align:center}
.demo-title{font-size:15px;font-weight:600;color:var(--text-soft)}
.demo-btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;min-width:160px;width:min(100%,320px);padding:0 18px;border:1px solid var(--mint);border-radius:12px;background:var(--panel);color:var(--mint);font:inherit;font-weight:600;font-size:15px;cursor:pointer;text-decoration:none}
.demo-btn:hover{background:#12362d}
.demo-note{font-size:14px;color:var(--muted)}
.demo-credit{font-size:13px;color:var(--muted)}
@keyframes result-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}

/* ---------- pricing ---------- */
.pricing-hero{padding-block:clamp(30px,4vw,52px) 8px}
.pricing-hero h1{font-size:clamp(32px,4vw,50px);max-width:18ch}
.pricing-hero .lead{font-size:var(--lead);color:var(--muted);margin-top:12px;max-width:60ch}
.sale-paused{margin-top:16px;display:inline-block;padding:8px 14px;border-radius:999px;background:var(--surface);color:var(--text-soft);font-size:14px}
.tier-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:36px}
.tier{display:flex;flex-direction:column;gap:14px;background:var(--surface);border-radius:var(--radius);padding:clamp(22px,2.4vw,30px)}
.tier--popular{background:var(--panel)}
.tier-badge{font-size:13.5px;color:var(--accent);font-weight:600}
.tier h2{font-size:22px}
.tier-price{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.tier-price .amount{font-family:var(--font-display);font-size:clamp(34px,3.6vw,44px);font-weight:650;line-height:1;font-variant-numeric:tabular-nums}
.tier-price .period{color:var(--muted);font-size:15px}
.tier-note{font-size:14px;color:var(--muted)}
.tier ul{list-style:none;display:grid;gap:8px;margin-top:2px}
.tier li{position:relative;padding-left:24px;font-size:15.5px;color:var(--text-soft)}
.tier li::before{content:"";position:absolute;left:2px;top:.55em;width:11px;height:6px;border-left:2px solid var(--mint);border-bottom:2px solid var(--mint);transform:rotate(-45deg)}
.tier .btn{margin-top:auto}
.tier-actions{margin-top:auto;display:grid;gap:8px}
.plan-note{font-size:14px;color:var(--muted);text-align:center}
.billing-toggle{display:inline-flex;padding:4px;border-radius:12px;background:var(--surface);gap:4px;margin-top:22px}
.billing-toggle button{min-height:40px;padding:0 16px;border:0;border-radius:12px;background:transparent;color:var(--text-soft);font:inherit;font-size:15px;cursor:pointer}
.billing-toggle button[aria-pressed="true"]{background:var(--accent);color:var(--accent-ink);font-weight:600}

/* ---------- docs ---------- */
.doc-hero{padding-block:clamp(28px,3.6vw,48px) 4px}
.doc-hero h1{font-size:clamp(32px,3.8vw,46px);max-width:22ch}
.doc-hero .lead{margin-top:12px;font-size:var(--lead);color:var(--muted);max-width:66ch}
.doc-meta{margin-top:14px;color:var(--muted);font-size:14px}
.doc-layout{display:grid;grid-template-columns:230px minmax(0,1fr);gap:clamp(28px,4vw,64px);padding-block:clamp(28px,3.6vw,44px) clamp(32px,4vw,56px);align-items:start}
.doc-toc{position:sticky;top:92px;align-self:start;font-size:14px}
.doc-toc p{font-size:13.5px;color:var(--muted);margin-bottom:8px}
.doc-toc a{display:block;padding:7px 0;color:var(--text-soft);text-decoration:none;line-height:1.35}
.doc-toc a:hover{color:var(--accent)}
.doc-body{max-width:74ch}
.doc-section{margin-bottom:38px;scroll-margin-top:96px}
.doc-section h2{font-size:var(--h2);font-size:clamp(22px,2.2vw,27px);margin-bottom:12px}
.prose p{margin-bottom:14px;color:var(--text-soft)}
.prose p:last-child{margin-bottom:0}
.prose ul,.prose ol{padding-left:22px;margin-bottom:14px;display:grid;gap:8px}
.prose li{color:var(--text-soft)}
.table-wrap{overflow-x:auto;margin:20px 0 8px;border-radius:14px;background:var(--surface)}
.data-table{width:100%;border-collapse:collapse;font-size:15px;min-width:520px}
.data-table caption{text-align:left;padding:14px 16px 4px;color:var(--muted);font-size:14px}
.data-table th{text-align:left;font-weight:600;color:var(--text);padding:12px 16px;background:var(--panel)}
.data-table td{padding:12px 16px;color:var(--text-soft);vertical-align:top}
.data-table tbody tr:nth-child(even) td{background:rgba(0,0,0,.14)}
.time-note{display:block;margin-top:8px;font-size:13.5px;color:var(--muted)}
.doc-cta{margin:30px 0;padding:22px 24px;background:var(--surface);border-radius:var(--radius);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px}
.doc-cta p{color:var(--text-soft);font-size:16px}

/* ---------- contact ---------- */
.contact-hero{padding-block:clamp(28px,3.6vw,48px) 0}
.contact-hero h1{font-size:clamp(32px,4vw,48px)}
.contact-hero .lead{margin-top:12px;font-size:var(--lead);color:var(--muted);max-width:58ch}
.contact-grid{display:grid;grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr);gap:clamp(28px,4vw,60px);padding-block:clamp(28px,3.6vw,44px) 0;align-items:start}
.contact-mail{display:inline-block;font-family:var(--font-display);font-size:clamp(21px,2.4vw,27px);font-weight:600;color:var(--text);text-decoration:none;margin:10px 0 18px;overflow-wrap:anywhere}
.contact-mail:hover{color:var(--accent)}
.contact-side p{color:var(--muted);font-size:15.5px;margin-bottom:12px}
.contact-side h2{font-size:19px;margin-top:22px;margin-bottom:8px}
.contact-form{background:var(--surface);border-radius:var(--radius);padding:clamp(20px,2.6vw,30px);display:grid;gap:16px}
.contact-form h2{font-size:22px}
.form-status{font-size:14.5px;color:var(--text-soft);min-height:22px}
.form-status[data-status="ok"]{color:var(--mint)}
.form-status[data-status="error"]{color:var(--danger)}
.contact-form button[type="submit"]{justify-self:start}

/* ---------- share ---------- */
.share-band{padding-block:clamp(30px,4vw,56px)}
.share-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,520px);gap:clamp(28px,4vw,56px);align-items:start}
.share-grid h1{font-size:clamp(30px,3.6vw,44px);max-width:20ch}
.share-lead{margin-top:12px;font-size:var(--lead);color:var(--muted);max-width:50ch}
.share-card{background:var(--surface);border-radius:22px;padding:clamp(18px,2.4vw,26px)}
.share-card h2{font-size:18px}
.share-card .result-facts{font-family:var(--font-text)}
.share-card .player{margin-top:18px}
.share-empty{background:var(--surface);border-radius:var(--radius);padding:26px;color:var(--muted);font-size:16px}
.share-empty h2{color:var(--text);font-size:20px;margin-bottom:8px}

/* ---------- misc ---------- */
.closing-links{margin:10px 0 0;padding-left:18px;display:grid;gap:6px}
.closing-links li{margin:0}
.eyebrow{font-size:14px;color:var(--mint);font-weight:600;letter-spacing:0}
.not-found{padding-block:80px;max-width:60ch}
.not-found h1{font-size:clamp(30px,4vw,44px);margin-bottom:12px}
.not-found p{color:var(--muted);margin-bottom:20px}

@media (max-width:1020px){
  .hero-grid{grid-template-columns:minmax(0,1fr);grid-template-areas:"head" "tool" "foot"}
  .hero-head{padding-top:0}
  .hero-title{max-width:20ch}
  .hero-wave{margin:14px 0 10px}
  .split,.faq-grid,.share-grid,.contact-grid{grid-template-columns:minmax(0,1fr)}
  .doc-layout{grid-template-columns:minmax(0,1fr)}
  .doc-toc{position:static;display:none}
  .tier-grid{grid-template-columns:minmax(0,1fr)}
  .footer-grid{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
}
@media (max-width:760px){
  .site-nav{position:absolute;left:0;right:0;top:100%;flex-direction:column;align-items:stretch;gap:2px;margin:0;padding:8px var(--gutter) 14px;background:var(--bg-deep);display:none}
  .site-nav[data-open="true"]{display:flex}
  .nav-link{padding:12px;min-height:46px}
  .menu-toggle{display:inline-flex}
  .header-inner{gap:12px;min-height:62px}
  .signin-link{display:none}
  .header-actions .btn{min-height:42px;padding:0 14px;font-size:14px}
  .steps-grid{grid-template-columns:minmax(0,1fr);gap:22px}
  .item-grid,.split .item-grid{grid-template-columns:minmax(0,1fr)}
  .footer-grid{grid-template-columns:minmax(0,1fr)}
  .footer-small{flex-direction:column;align-items:flex-start}
  .tool-card{padding:14px;border-radius:18px}
  .hero-note,.hero-lead{max-width:100%}
}
@media (prefers-reduced-motion:reduce){
  *,*::before,*::after{animation:none!important;transition:none!important}
}

/* The file picker inside the tool: a box a visitor can see and press. */
.dropzone{display:grid;justify-items:center;gap:8px;width:100%;padding:16px 14px;border-radius:12px;border:1px solid #5E8F7C;background:#0F2E27;cursor:pointer;text-align:center;transition:border-color .15s ease,background-color .15s ease}
.dropzone:hover{border-color:var(--mint);background:#13372F}
.dropzone.is-over,.dropzone:focus-within{border-color:var(--accent)}
.dropzone.is-missing{border-color:var(--danger);border-width:2px}
.dropzone.is-busy{border-color:var(--accent);cursor:progress}
.dropzone.is-busy .dz-choose{opacity:.55;pointer-events:none}
.dropzone .field-error{color:var(--danger);font-size:.9rem;font-weight:600;text-align:center}
.dz-choose{display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:0 14px;border-radius:999px;background:var(--accent);color:#12241F;font-weight:600;font-size:.875rem}
/* Reading pages (guides) */
.guide-hero{padding-block:clamp(36px,6vw,64px) clamp(16px,2vw,24px)}
.guide-hero h1{font-size:clamp(2rem,4vw,3rem);line-height:1.08;margin:0 0 12px;max-width:22ch}
.guide-lead{margin:0;max-width:60ch;color:var(--ink-soft,#C9D8D1);font-size:1.0625rem;line-height:1.6}
.guide-cta{margin:18px 0 0}
.guide-grid{display:grid;grid-template-columns:minmax(0,72ch) minmax(190px,1fr);gap:clamp(32px,5vw,72px);align-items:start;padding-bottom:clamp(40px,6vw,72px)}
.guide-grid>*{min-width:0}
.guide-body section + section{margin-top:clamp(28px,4vw,44px)}
.guide-body h2{font-size:1.375rem;line-height:1.25;margin:0 0 10px}
.guide-body p{margin:0 0 14px;line-height:1.7;max-width:72ch}
.guide-aside{background:var(--panel);border-radius:16px;padding:20px 22px}
.guide-aside h2{font-size:.9375rem;margin:0 0 8px;color:var(--text)}
.guide-aside ul{list-style:none;margin:0;padding:0;display:grid;gap:2px;min-width:0}
.guide-aside li{min-width:0}
.guide-aside a{display:inline-flex;align-items:center;min-height:44px;max-width:100%;overflow-wrap:anywhere;color:var(--ink)}
@media (max-width:900px){.guide-grid{grid-template-columns:minmax(0,1fr)}}

/* --- page fixes: form fields, billing toggle, share + not-found --- */
.contact-form{display:grid;gap:16px}
.contact-form .field{display:grid;gap:6px}
.contact-form input,.contact-form textarea{width:100%;min-height:44px;padding:10px 12px;border-radius:10px;border:1px solid #6E9F8C;background:#0B2A23;color:var(--text);font:inherit;font-size:16px;line-height:1.45}
.contact-form textarea{min-height:140px;resize:vertical}
.contact-form input:hover,.contact-form textarea:hover{border-color:#A9C9BC}
.contact-form input:focus-visible,.contact-form textarea:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-color:var(--accent)}
.billing-toggle{display:inline-flex;gap:4px;padding:4px;border-radius:12px;background:#0B2A23;border:1px solid #2F5A4C}
.billing-toggle input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.billing-toggle label{display:inline-flex;align-items:center;min-height:40px;padding:0 18px;border-radius:12px;font-size:15px;color:var(--text-soft);cursor:pointer}
.billing-toggle label:hover{color:var(--text)}
.billing-toggle input:checked+label{background:var(--accent);color:var(--accent-ink);font-weight:600}
.billing-toggle input:focus-visible+label{outline:2px solid var(--accent);outline-offset:2px}
.tier-grid.tier-grid--annual{display:none}
.billing-toggle:has(#billing-annual:checked)~.tier-grid.tier-grid--monthly{display:none}
.billing-toggle:has(#billing-annual:checked)~.tier-grid.tier-grid--annual{display:grid}
.share-page{max-width:var(--shell)}
.share-hero h1,.share-page h1{font-size:clamp(30px,3.6vw,46px);line-height:1.08;margin:0;max-width:24ch}
.share-hero p,.share-page .page-lede{margin:14px 0 0;max-width:62ch;color:var(--text-soft);font-size:17px;line-height:1.6}
.share-stage{margin-top:28px}
.notfound{padding:96px 0 120px}
.notfound h1{font-size:clamp(30px,3.6vw,46px);line-height:1.08;margin:0 0 12px}
.notfound p{max-width:56ch;color:var(--text-soft);font-size:17px;line-height:1.6;margin:0 0 24px}

/* Airy light surfaces: keep the tool clear and calm on first visit. */
html,body{background:var(--bg);color:var(--text)}
.site-header{background:rgba(247,248,245,.94);border-bottom:1px solid var(--line);backdrop-filter:blur(12px)}
.site-footer{background:var(--bg-deep)}
.tool-card,.item-card,.aside-note,.tier,.contact-form,.share-card,.share-stage,.share-cta,.sale-paused,.tool-progress,.tool-message,.tool-result,.tool-more-body{background:var(--surface);border:1px solid var(--line);box-shadow:0 10px 30px rgba(32,57,44,.045)}
.section--panel{background:#F0F4EF}
.tool-zone,.dropzone,.input,.select,.contact-form input,.contact-form textarea,.billing-toggle{background-color:#FBFCFA;color:var(--text);border-color:var(--line)}
/* A field's own edge has to be seen against the white card it sits on
   (WCAG 1.4.11, 3:1): the divider line used for cards is too faint for it. */
select,.input,.select,.field select,.field .select,.contact-form input,.contact-form textarea{border:2px solid #3E6A55}
.tool-zone:hover,.tool-zone.is-over,.tool-zone.drag-over,.tool-zone[data-drag="true"],.dropzone:hover,.dropzone.is-over,.dropzone:focus-within{background:#F1F6F1;border-color:#A8C7B5}
.tool-zone.is-ready{background:#F7FAF7;border-color:#B9D0C2}
.input:focus,.select:focus,.contact-form input:focus-visible,.contact-form textarea:focus-visible{outline-color:#91B8A2;border-color:#91B8A2}
.record-btn{background:#EAF3EE;color:#24543F;border-color:#C9DDD1}
.record-btn:hover{background:#DDECE2;border-color:#A9CBB5}
.dz-choose{background:#EAF3EE;color:#24543F;border:1px solid #C9DDD1}
.dz-choose:hover{background:#DDECE2;border-color:#A9CBB5}
.btn{background:#EAF3EE;color:#24543F}
.btn--primary,.tier-cta--free,.play-btn{background:var(--accent);color:var(--accent-ink)}
.btn--primary:hover,.tier-cta--free:hover,.play-btn:hover{background:var(--accent-hover);color:var(--accent-ink)}
.btn--secondary,.btn--quiet{background:#EAF3EE;color:#24543F}
.btn--secondary:hover,.btn--quiet:hover{background:#DDECE2;color:#1C4634}
.quiet-link{color:#426E5A}
.quiet-link:hover{color:#26523D}
.dz-hint,.tool-allowance,.tool-note,.demo-row,.demo-credit,.faq-item dd,.hero-note,.footer-note,.footer-small,.section-lead,.aside-note p{color:var(--muted)}
.input::placeholder,.contact-form input::placeholder,.contact-form textarea::placeholder{color:#84928A}
.select{background-image:url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='9' viewBox='0 0 14 9'%3E%3Cpath d='M1 1l6 6 6-6' fill='none' stroke='%23718178' stroke-width='2' stroke-linecap='round'/%3E%3C/svg%3E")}
.tool-message--error h3{color:#A64032}
.stage-chip,.stage-track{background:#EEF3EF}
.stage-dot{fill:#E5EEE7;stroke:#B8CABE}
.stage-index,.stage-name,.stage-caption,.stage-figure figcaption{fill:#52685C;color:#52685C}
.stage-name.is-done{fill:#24543F;color:#24543F}
.stage-dot.is-done,.stage-fill{fill:#6DA486}
.stage-dot.is-done{stroke:#6DA486}
.seek::-webkit-slider-runnable-track,.seek::-moz-range-track{background:#E0E8E1}
.share-hero p,.share-page .page-lede,.notfound p,.guide-lead{color:var(--text-soft)}
.app-hook{background:#F0F4EF;color:var(--text-soft)}
.footer-group a,.footer-small a{color:#52685C}
.site-footer a{color:#426E5A}
.site-footer .brand-name{color:var(--text)}

/* Unified visual system inspired by Saaspo: clear hierarchy, precise grids, restrained blue. */
:root{
  --bg:#F4F7FB;--bg-deep:#EAF0F8;--surface:#FFFFFF;--panel:#EEF3F9;
  --text:#17283D;--text-soft:#394F69;--muted:#586D84;--line:#D7E1ED;
  --accent:#2878E8;--accent-hover:#1769D6;--accent-press:#1258B8;
  --accent-ink:#FFFFFF;--mint:#2878E8;color-scheme:light;
}
html{background:var(--bg);scroll-behavior:smooth;scroll-padding-top:84px}
body{background:var(--bg);color:var(--text);letter-spacing:.002em}
a{color:#245EAA}
:focus-visible{outline-color:#2878E8}
.shell{width:100%;max-width:1200px;margin-inline:auto;padding-inline:clamp(20px,4vw,40px)}
.container{width:100%;max-width:1200px;margin-inline:auto;padding-inline:clamp(20px,4vw,40px)}

/* Shared navigation and footer */
.site-header{background:rgba(255,255,255,.96);border-bottom:1px solid var(--line);box-shadow:0 3px 18px rgba(28,57,91,.045);backdrop-filter:blur(12px)}
.header-inner{min-height:72px}
.brand,.site-header .brand{color:var(--text);gap:11px;font-size:20px}
.brand-mark,.brand-logo{width:34px;height:34px}
.site-nav{gap:8px}
.nav-link{padding-inline:14px;color:var(--muted)}
.nav-link:hover,.nav-link[aria-current="page"]{color:var(--text);background:#EEF3F9}
.nav-dropdown{position:relative}
.nav-dropdown summary{gap:8px;cursor:pointer;list-style:none}
.nav-dropdown summary::-webkit-details-marker{display:none}
.nav-chevron{width:7px;height:7px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:translateY(-2px) rotate(45deg)}
.nav-dropdown[open] .nav-chevron{transform:translateY(2px) rotate(225deg)}
.nav-dropdown-panel{position:absolute;top:calc(100% + 10px);left:0;z-index:10;display:grid;min-width:230px;padding:8px;border:1px solid #D9E3F5;border-radius:16px;background:#fff;box-shadow:0 18px 40px #1B376022}
.nav-dropdown-panel a{display:block;padding:11px 12px;border-radius:10px;color:#243D64;font-size:14px;text-decoration:none;white-space:nowrap}
.nav-dropdown-panel a:hover,.nav-dropdown-panel a[aria-current="page"]{background:#EEF3FF;color:#245BFF}
.nav-dropdown summary:focus-visible,.nav-dropdown-panel a:focus-visible{outline:3px solid #245BFF;outline-offset:2px}
.nav-cta,.nav-cta:hover{background:#2878E8;color:#fff;border:0;border-radius:10px;padding-inline:18px}
.site-footer{background:#EAF0F8;border-top:1px solid var(--line)}
.footer-heading{color:#314965}
.footer-group a,.footer-small a,.site-footer a{color:#245EAA}
.footer-group a:hover,.footer-small a:hover,.site-footer a:hover{color:#124982}
.site-footer .brand-name{color:var(--text)}
.footer-note,.footer-small{color:var(--muted)}
.app-hook{background:#F8FAFD;color:#425A74;border:1px solid var(--line);border-radius:12px}
@media(max-width:760px){.site-nav{background:#fff;border-bottom:1px solid var(--line);box-shadow:0 12px 24px rgba(25,55,91,.08)}.menu-toggle{background:#EEF3F9;color:var(--text)}}
@media(max-width:760px){.nav-dropdown-panel{position:static;min-width:0;margin:0 8px 8px;padding:4px 0 4px 12px;border:0;border-left:2px solid #D9E3F5;border-radius:0;box-shadow:none}.nav-dropdown-panel a{white-space:normal}}

/* Homepage: soft blue canvas around a high-contrast, calm studio card */
.hero-band{position:relative;isolation:isolate;overflow:hidden;padding-block:clamp(38px,5.5vw,76px) clamp(48px,6.5vw,88px);background:radial-gradient(ellipse at 88% 8%,rgba(40,120,232,.09),transparent 34%),linear-gradient(180deg,#F8FAFD 0%,#EEF3F9 100%);border-bottom:1px solid var(--line);color:var(--text)}
.hero-band::after{content:"";position:absolute;z-index:-1;right:-8%;bottom:-45%;width:min(52vw,700px);aspect-ratio:1;border:1px solid rgba(40,120,232,.1);border-radius:50%;box-shadow:0 0 0 34px rgba(40,120,232,.025),0 0 0 72px rgba(40,120,232,.018),0 0 0 112px rgba(40,120,232,.012);pointer-events:none}
.hero-grid{position:relative;gap:clamp(28px,4vw,64px);grid-template-columns:minmax(0,1fr) minmax(0,590px)}
.hero-head{padding-top:clamp(8px,2vw,26px)}
.hero-title{max-width:13ch;font-size:clamp(42px,5.1vw,68px);line-height:1.02;letter-spacing:-.045em;color:var(--text)}
.hero-wave{width:min(390px,100%);height:48px;margin:22px 0 0;color:var(--accent)}
.hero-wave path{stroke-width:2.2}
.hero-lead{max-width:42ch;font-size:clamp(17px,1.55vw,19px);line-height:1.65;color:#425A74}
.hero-links{gap:24px;margin-top:16px}
.hero-band .quiet-link,.quiet-link{color:#245EAA}
.hero-band .quiet-link:hover,.quiet-link:hover{color:#124982}
.tool-card{position:relative;padding:clamp(20px,2.4vw,30px);border:1px solid #D5E0ED;border-radius:20px;background:#fff;color:var(--text);box-shadow:0 18px 52px rgba(25,55,91,.1),0 2px 8px rgba(25,55,91,.035)}
.tool-head .tool-title,.tool-card h2,.tool-card h3{color:var(--text)}
.tool-head .tool-badge{color:var(--muted)}
.tool-zone{gap:12px;padding:18px;border:1px solid #CEDBE9;border-radius:14px;background:#F4F7FB}
.tool-zone.drag-over,.tool-zone[data-drag="true"]{background:#EAF2FC;border-color:#2878E8}
.dropzone{min-height:144px;gap:10px;padding:20px 16px;border:1px dashed #AFC1D7;border-radius:12px;background:#F8FAFD;color:var(--text);transition:background-color .18s ease,border-color .18s ease,transform .18s ease}
.dropzone:hover,.dropzone.is-over,.dropzone:focus-within{background:#EEF4FC;border-color:#2878E8}
.dropzone strong{font-size:16px;color:var(--text)}
.dropzone .dz-hint{color:var(--muted)}
.dz-choose{min-height:40px;padding-inline:18px;border-radius:9px;background:#E8F1FC;color:#185FBF;border:1px solid #C9DCF5}
.dz-choose:hover{background:#DCEBFC;border-color:#A9C9F0}
.record-btn{min-height:46px;border-radius:9px;background:#EAF2FC;color:#185FBF;border-color:#C9DCF5}
.record-btn:hover{background:#DCEBFC;border-color:#A9C9F0}
.field{gap:7px}
.field label{font-size:14px;font-weight:600;color:#394F69}
.field-hint,.tool-limit,.tool-allowance,.tool-note,.demo-row,.demo-credit,.hero-note,.footer-note,.footer-small,.section-lead,.faq-item dd,.aside-note p,.tier-note,.plan-note,.doc-meta,.time-note,.voice-card__note{color:var(--muted)}
.select,.input,.contact-form input,.contact-form textarea{min-height:48px;border:1px solid #C8D6E6;border-radius:10px;background:#fff;color:var(--text)}
.select{appearance:auto;padding-right:12px;background:#fff!important;background-image:none!important;color:var(--text)!important}
.select option,.select optgroup{background-color:#fff;color:var(--text)}
.select:hover,.input:hover,.contact-form input:hover,.contact-form textarea:hover{border-color:#8CAED9}
.select:focus-visible,.input:focus-visible,.contact-form input:focus-visible,.contact-form textarea:focus-visible{outline:3px solid rgba(40,120,232,.2);outline-offset:1px;border-color:#2878E8}
.input::placeholder,.contact-form input::placeholder,.contact-form textarea::placeholder{color:#7B8DA2}
.btn{border-radius:10px;font-weight:650;transition:background-color .18s ease,color .18s ease,box-shadow .18s ease,transform .18s ease}
.btn--primary,.tier-cta--free,.play-btn{background:#2878E8;color:#fff;box-shadow:0 4px 14px rgba(40,120,232,.2)}
.btn--primary:hover,.tier-cta--free:hover,.play-btn:hover{background:#1769D6;color:#fff;box-shadow:0 7px 18px rgba(40,120,232,.25);transform:translateY(-1px)}
.btn--primary[aria-disabled="true"],.btn--primary:disabled{background:#245BFF;color:#fff;box-shadow:none;opacity:.62}
.btn--secondary,.btn--quiet{background:#EAF1F9;color:#2F4B6C;border:1px solid #D8E3EF}
.btn--secondary:hover,.btn--quiet:hover{background:#DEEAF7;color:#193D68}
.tool-primary-zone .btn--primary{min-height:54px;border-radius:12px;font-size:16px}
.tool-more summary{color:#344B66;font-weight:600}
.tool-more-body,.tool-progress,.tool-message,.tool-result{border:1px solid var(--line);border-radius:14px;background:#F7F9FC}
.progress-track{background:#DCE6F1}.progress-fill{background:#2878E8}
.stage-chip{background:#EAF0F7;color:#586D84}
.stage-chip.is-done{background:#E4F0FF;color:#1769D6}
.stage-chip.is-now{background:#2878E8;color:#fff}
.seek::-webkit-slider-runnable-track,.seek::-moz-range-track{background:#D8E3EF}
.seek::-webkit-slider-thumb,.seek::-moz-range-thumb{background:#2878E8}

/* Consistent page rhythm and editorial grid */
.section{padding-block:clamp(56px,7vw,92px)}
.section--panel,.section--tone{background:#EAF0F8}
.section-head{max-width:66ch}
.section-head h2,main h2{letter-spacing:-.03em}
.section-lead{max-width:62ch;line-height:1.65}
.steps-grid{gap:24px 46px;margin-top:28px}
.step{grid-template-columns:42px minmax(0,1fr);gap:16px}
.step-no{display:grid;place-items:center;width:34px;height:34px;padding:0;border:1px solid #C9DCF5;border-radius:50%;background:#EAF2FC;color:#1769D6;font-size:13px;font-variant-numeric:tabular-nums}
.step p,.item-card p,.prose p,.contact-questions li,.faq-item dd{color:#425A74;line-height:1.72}
.item-card,.aside-note,.tier,.contact-form,.share-card,.share-stage,.share-cta,.contact-card,.voice-card{border:1px solid #D7E1ED;border-radius:16px;background:#fff;box-shadow:0 10px 30px rgba(25,55,91,.055)}
.item-card{padding:clamp(22px,3vw,32px);transition:transform .2s ease,box-shadow .2s ease}
.item-card:hover{transform:translateY(-2px);box-shadow:0 16px 34px rgba(25,55,91,.085)}
.tier{padding:clamp(22px,2.8vw,32px);gap:16px}
.tier--popular{background:#EEF4FC;border-color:#C9DCF5}
.tier-badge{color:#1769D6}
.billing-toggle{border:1px solid #D7E1ED;background:#EAF0F8;border-radius:10px;padding:5px}
.billing-toggle label{border-radius:7px;color:#425A74}
.billing-toggle input:checked+label,.billing-toggle button[aria-pressed="true"]{background:#1B5FC8;color:#fff}
.faq-item{border-bottom:1px solid #D7E1ED;padding-block:14px}
.section-list li,.section-items li,.contact-questions li{padding-block:9px}
h1,h2,h3,.section-lead{text-wrap:balance}
p,li,dd{text-wrap:pretty}
.faq-item dt{color:#203751}
.data-table-wrap,.table-wrap{border:1px solid #D7E1ED;border-radius:14px;overflow:auto;background:#fff}
.data-table tbody tr:nth-child(even) td{background:#F2F6FB}
.data-table th{background:#EAF0F8;color:#263D58}
.data-table td{color:#425A74}
.guide-hero h1,.page-hero h1,.section--head h1{font-size:clamp(36px,4.8vw,56px);line-height:1.06;letter-spacing:-.04em;color:var(--text)}
.guide-hero,.page-hero,.section--head{padding-block:clamp(46px,6vw,76px) clamp(24px,3vw,38px);background:linear-gradient(180deg,#F8FAFD 0%,#F0F4FA 100%);border-bottom:1px solid var(--line)}
.page-hero .lead,.guide-lead,.section--head .lede{margin-top:14px;font-size:var(--lead);line-height:1.65;color:#425A74;max-width:66ch}
.legal-body,.reading-wide{max-width:900px;margin-inline:auto}
.legal-body h2,.guide-body h2{margin:34px 0 12px;font-size:clamp(23px,2.3vw,30px);letter-spacing:-.02em;color:#203751}
.legal-body p,.legal-body li,.guide-body p{color:#425A74;line-height:1.75}
.legal-body p+p,.guide-body p+p{margin-top:14px}
.prose p{color:#425A74;line-height:1.75}
.doc-contact a,.contact-email,.contact-mail{color:#245EAA}
.doc-cta,.aside-note,.guide-aside{border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 10px 30px rgba(25,55,91,.055)}
.contact-form{padding:clamp(22px,3vw,34px);gap:18px}
.contact-form h2{font-size:23px}
.form-status[data-status="ok"]{color:#1769A6}
.share-page{padding-top:clamp(38px,5vw,64px)}
.share-stage{padding:clamp(20px,3vw,32px)}
.share-empty{background:#F1F5FA;border:1px solid var(--line);border-radius:14px;color:#52677F}
.notfound{padding-block:clamp(80px,10vw,140px)}
.stage-dot{fill:#E4EDF8;stroke:#B9CBE0}
.stage-index,.stage-name,.stage-caption,.stage-figure figcaption{fill:#52677F;color:#52677F}
.stage-name.is-done{fill:#245EAA;color:#245EAA}
.stage-track{fill:#DCE6F1}
.stage-fill,.stage-dot.is-done{fill:#2878E8}
.stage-dot.is-done{stroke:#2878E8}
.stage-check{fill:#fff;color:#fff}
.stage-figure figcaption{color:#52677F}
@media(max-width:1020px){.hero-grid{gap:24px}.hero-title{max-width:18ch}.tier-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:760px){.hero-band{padding-block:30px 42px}.hero-title{font-size:clamp(38px,10vw,52px)}.tool-card{padding:16px}.section{padding-block:52px}.tier-grid{grid-template-columns:1fr}.item-card:hover{transform:none}.guide-hero,.page-hero,.section--head{padding-block:38px 24px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}*,*::before,*::after{animation:none!important;transition:none!important}}

/* Expressive music studio: shared rhythm and vivid blue across every route. */
:root{--bg:#F6F8FF;--bg-deep:#EAF0FF;--panel:#EDF2FF;--accent:#245BFF;--accent-hover:#1647DF;--mint:#245BFF;--font-display:"Instrument Sans",system-ui,sans-serif;--h2:clamp(30px,3.4vw,44px)}
h1,h2,h3{font-family:var(--font-display);font-weight:700;letter-spacing:-.045em}
body{letter-spacing:0;line-height:1.65}
.site-header{background:rgba(255,255,255,.92);box-shadow:none}
.header-inner{min-height:76px}.site-nav{margin-left:auto}.brand{letter-spacing:-.04em}
.hero-band{background:radial-gradient(ellipse at 88% 18%,#C4D5FF 0%,transparent 42%),radial-gradient(ellipse at 8% 88%,#DFDAFF 0%,transparent 42%),#F2F5FF;padding-block:64px 80px}
.hero-band::after{border-color:rgba(36,91,255,.14);box-shadow:0 0 0 30px rgba(36,91,255,.04),0 0 0 62px rgba(36,91,255,.025)}
.hero-grid{gap:24px 56px;grid-template-columns:minmax(0,1fr) minmax(0,550px)}
.hero-title{font-size:clamp(46px,5.4vw,72px);line-height:1.04;letter-spacing:-.055em;color:#152852}
.hero-head{padding-top:12px}.hero-lead{font-size:18px;line-height:1.7;color:#42547C}.hero-foot{align-self:start}
.hero-wave{height:56px;color:#245BFF;filter:drop-shadow(0 5px 7px rgba(36,91,255,.16));animation:wave-breathe 4s ease-in-out infinite;transform-origin:left center}
.tool-card{border-radius:24px;border-color:#D5DFFF;box-shadow:0 22px 60px rgba(48,77,165,.14);background:#fff}
.tool-zone{background:#F3F6FF;border-color:#D9E2FF}.dropzone{background:#FAFBFF;border-color:#A9BFFF;border-radius:16px}
.record-btn,.dz-choose{background:#EAF0FF;color:#234FCB;border-color:#C9D7FF;border-radius:999px}
.btn--primary,.tier-cta--free,.nav-cta{background:#245BFF;color:#fff;box-shadow:0 6px 18px rgba(36,91,255,.22);border-radius:999px}
.btn--primary:hover,.tier-cta--free:hover,.nav-cta:hover{background:#1647DF;color:#fff;transform:translateY(-2px)}
.tool-primary-zone .btn--primary{border-radius:999px;min-height:54px}
.select,.input{border-radius:12px;border-color:#CCD8EF}.select:focus-visible,.input:focus-visible{outline-color:#A8BEFF}
.section--tone,.section--panel{background:#EDF2FF}.section{padding-block:clamp(48px,4.4vw,60px)}
.step{padding:18px;background:#fff;border:1px solid #DFE6F5;border-radius:20px;box-shadow:0 6px 20px rgba(35,65,130,.035)}
.step-no{background:#245BFF;color:#fff;border:0;width:36px;height:36px;font-weight:700}
.item-card,.tier,.aside-note,.voice-card,.contact-card{border-radius:20px;border-color:#DDE5F5}
.tier--popular{background:#EEF3FF;border-color:#86A5FF;box-shadow:0 12px 32px rgba(36,91,255,.1)}
.tier-badge{color:#245BFF}.billing-toggle{border-radius:999px}.billing-toggle label{border-radius:999px}
.guide-hero,.page-hero,.section--head{background:radial-gradient(ellipse at 90% 0%,#DCE6FF,transparent 65%),#F2F5FF}
.site-footer{background:#EAF0FF}.footer-heading{color:#203D78}.footer-group a{color:#425B8C}
@keyframes wave-breathe{0%,100%{transform:scaleY(.85);opacity:.75}50%{transform:scaleY(1.15);opacity:1}}
@media(max-width:1020px){.hero-grid{grid-template-columns:1fr}.hero-title{max-width:19ch}.hero-band{padding-block:40px 52px}}
@media(max-width:760px){.hero-title{font-size:44px}.hero-band{padding-block:30px 42px}.section{padding-block:48px}.step{padding:20px}.site-nav{margin-left:0}}
@media(prefers-reduced-motion:reduce){.hero-wave{animation:none}.btn--primary:hover,.tier-cta--free:hover{transform:none}}

/* Music accents and clear component spacing. */
.music-equalizer{display:flex;align-items:flex-end;gap:5px;height:30px;margin-top:24px;color:#299EFF}
.music-equalizer span{display:block;width:5px;height:22px;border-radius:2px;background:currentColor;transform-origin:center bottom;animation:equalizer-beat 1.1s ease-in-out infinite}
.music-equalizer span:nth-child(1){height:8px;animation-delay:-.3s}
.music-equalizer span:nth-child(2){height:16px;animation-delay:-.7s}
.music-equalizer span:nth-child(3){height:26px;animation-delay:-.1s}
.music-equalizer span:nth-child(4){height:14px;animation-delay:-.5s}
.music-equalizer span:nth-child(5){height:19px;animation-delay:-.9s}
@keyframes equalizer-beat{0%,100%{transform:scaleY(.45)}45%{transform:scaleY(1)}75%{transform:scaleY(.65)}}
.tool-row{display:flex;flex-direction:column;align-items:center;gap:18px;width:100%}
.tool-controls{gap:18px;margin-top:20px}.tool-primary-zone{margin-top:18px}.tool-more{margin-top:20px}
.stage-figure{background:#fff;border:1px solid #DCE4FF;border-radius:18px;padding:24px;margin-top:36px;max-width:820px}
.stage-dot{fill:#EDF1FF;stroke:#A8BAFF}.stage-dot.is-done,.stage-fill{fill:#245BFF;stroke:#245BFF}
.stage-track{fill:#E3EAFF}.stage-name,.stage-index,.stage-caption{fill:#334A78;color:#334A78}
.stage-name.is-done{fill:#245BFF}.stage-check{fill:#fff;color:#fff}
.stage-figure figcaption{color:#3D5278}
.site-footer{background:#fff;border-top:1px solid #DCE4F5}
.footer-brand{display:block}.footer-brand .brand{display:inline-flex}.footer-note{font-family:var(--font-text);font-weight:400;color:#344760;line-height:1.75;max-width:34ch;margin-top:18px}
.footer-heading{color:#17283D}.footer-group a,.footer-small,.footer-small a,.site-footer a{color:#334A70}
.site-footer a:hover{color:#245BFF}.footer-small{border-top:1px solid #E1E7F2}.footer-small p{color:#344760}
.footer-apphook .app-hook{border:0;color:#344760}.footer-apphook .app-hook span{color:#344760}
@media(prefers-reduced-motion:reduce){.music-equalizer span{animation:none}}
@media(max-width:760px){.music-equalizer{margin-top:20px}.stage-figure{padding:16px}.footer-note{max-width:48ch}}

/* Contact card owns its inset; the embedded form shares that content edge. */
.contact-card{padding:clamp(24px,3.5vw,36px);min-width:0}
.contact-card h2{margin:0 0 16px}
.contact-card .contact-note{color:#344760;line-height:1.75;margin:0 0 16px}
.contact-card .contact-email{color:#344760;line-height:1.75;margin:0 0 24px;overflow-wrap:anywhere}
.contact-card .contact-form{padding:24px 0 0;border:0;border-top:1px solid #DFE6F5;border-radius:0;box-shadow:none;background:transparent}
.contact-questions{padding-left:22px;display:grid;gap:20px;margin-top:20px}
.contact-questions li p{margin-top:6px}
@media(max-width:760px){.contact-card{padding:22px}.contact-grid{padding-top:0}}

/* The outer studio surface never inherits the retired green hover palette. */
.tool-zone,.tool-zone:hover,.tool-zone.is-ready,.tool-zone.is-over,.tool-zone.drag-over,.tool-zone.is-drag,.tool-zone[data-drag="true"],.tool-zone[data-dragging="true"]{background:#F3F6FF;border-color:#D9E2FF}
.tool-zone{cursor:default}
.tool-zone.is-over,.tool-zone.drag-over,.tool-zone.is-drag,.tool-zone[data-drag="true"],.tool-zone[data-dragging="true"]{background:#EDF2FF;border-color:#A9BFFF}

/* Browser audio effects: one tool per page. */
.effects-page{background:#F4F7FF}
.effects-hero{overflow:hidden;background:radial-gradient(circle at 78% 42%,#D3D5FF 0,transparent 32%),linear-gradient(125deg,#E8EFFF 0%,#F7F8FF 60%,#EEE9FF 100%);border-bottom:1px solid #DBE4F7}
.effects-hero-inner{padding-block:clamp(28px,4vw,52px)}
.effects-eyebrow,.effects-step{display:block;color:#315CC2;font-size:13px;font-weight:750;letter-spacing:.12em;text-transform:uppercase}
.effects-hero h1{max-width:20ch;margin:10px 0 12px;font-size:clamp(38px,5vw,62px);line-height:1.02;letter-spacing:-.05em;color:#142853}
.effects-lead{max-width:72ch;color:#334A70;font-size:clamp(16px,1.8vw,19px);line-height:1.5}
.effects-tool{margin-top:clamp(24px,3vw,36px)}
.effects-workspace{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.effects-input,.effects-settings,.effects-result{padding:clamp(24px,3vw,38px);border:1px solid #D7E0F4;border-radius:24px;background:#fff;box-shadow:0 14px 36px #27406B0A}
.effects-input,.effects-settings{min-height:320px}
.effects-workspace h2,.effects-result h2{margin:12px 0 12px;font-size:clamp(26px,2.7vw,36px);line-height:1.1;color:#172B55}
.effects-workspace p,.effects-result p,.effects-info p{color:#425674;line-height:1.6}
.effects-input input[type=file]{position:absolute;width:1px;height:1px;opacity:0;overflow:hidden}
.effects-file-button{display:inline-flex;align-items:center;justify-content:center;min-height:48px;margin-top:28px;padding:10px 20px;border:1.5px solid #245BFF;border-radius:12px;color:#245BFF;font-weight:700;cursor:pointer}
.effects-file-button:hover{background:#EAF0FF}
.effects-input input:focus-visible+.effects-file-button{outline:3px solid #245BFF;outline-offset:3px}
.effects-file-name{display:block;max-width:100%;margin-top:12px;color:#60718B;font-size:14px;overflow-wrap:anywhere}
.effects-settings label{display:flex;justify-content:space-between;gap:10px;margin:24px 0 8px;font-weight:700;color:#263B60}
.effects-settings input[type=range]{width:100%;accent-color:#245BFF}
.effects-settings>p{min-height:50px;margin:10px 0 20px;font-size:15px}
.effects-render,.effects-result-actions a{display:inline-flex;align-items:center;justify-content:center;min-height:50px;padding:10px 22px;border:0;border-radius:12px;background:#245BFF;color:#fff;font-weight:750;text-decoration:none;cursor:pointer}
.effects-render:hover,.effects-result-actions a:hover{background:#1647DF;color:#fff}
.effects-render:disabled{background:#B7C8E6;color:#334B6A;cursor:not-allowed}
.effects-error{margin-top:12px!important;color:#9A382C!important;font-weight:650}.effects-error-block{display:grid;gap:12px;justify-items:start;margin-top:12px}.effects-error-block .effects-error{margin:0!important}.effects-retry{min-height:44px;padding:10px 22px;border:1px solid #245BFF;border-radius:10px;background:#fff;color:#245BFF;font:inherit;font-weight:700;cursor:pointer}
.effects-result{display:flex;align-items:center;justify-content:space-between;gap:24px;margin-top:16px;background:linear-gradient(110deg,#fff 0%,#F0F3FF 100%)}
.effects-result-actions{display:grid;gap:14px;min-width:min(360px,100%)}
.effects-result-actions audio{width:100%;min-width:260px}
.effects-info{display:grid;grid-template-columns:1fr 1fr;gap:24px;padding-bottom:clamp(50px,6vw,82px)}
.effects-info>div{padding:24px 0 0;border:0;border-top:1px solid #D9E1F3;border-radius:0;background:transparent}
.effects-info h2,.effects-faq h2{margin:12px 0;font-size:clamp(25px,2.5vw,34px)}
.effects-info a{display:inline-block;margin-top:18px;color:#245BFF;font-weight:700}
.effects-faq{padding-bottom:clamp(70px,8vw,110px)}
.effects-faq>div{max-width:820px}
.effects-faq details{padding:17px 0;border-bottom:1px solid #D5DFF1}
.effects-faq summary{color:#1F365E;font-weight:700;cursor:pointer}
.effects-faq details p{padding-top:10px;color:#425674}
.effects-home{display:flex;align-items:center;justify-content:space-between;gap:24px;margin-block:clamp(24px,3vw,40px);padding-block:20px;border-top:1px solid #D6E0F3;border-bottom:1px solid #D6E0F3}
.effects-home h2{margin:8px 0 10px}.effects-home p:not(.effects-eyebrow){max-width:60ch;color:#425674}
.effects-home-links{display:grid;gap:10px;min-width:260px}
.effects-home-links a{display:flex;justify-content:space-between;gap:20px;padding:12px 16px;border:1px solid #D8E3EF;border-radius:12px;background:#EAF1F9;color:#2F4B6C;font-weight:600;text-decoration:none}
.effects-home-links a:hover{background:#DEEAF7;color:#193D68}
@media(max-width:760px){.effects-workspace,.effects-info{grid-template-columns:1fr}.effects-hero-inner{padding-block:28px 40px}.effects-hero h1{font-size:clamp(36px,9vw,48px)}.effects-input,.effects-settings{min-height:0}.effects-result,.effects-home{display:grid}.effects-result-actions{min-width:0}.effects-result-actions audio{min-width:0}.effects-home-links{min-width:0}}
@media(max-width:760px){.effects-hero-inner{padding-block:22px 32px}.effects-hero h1{margin:8px 0;font-size:clamp(34px,8vw,42px)}.effects-lead{font-size:15px;line-height:1.45}.effects-tool{margin-top:18px}.effects-workspace{gap:10px}.effects-input,.effects-settings{padding:18px 20px;border-radius:20px}.effects-input{display:flex;flex-direction:column}.effects-input h2,.effects-settings h2{display:none}.effects-input p{order:4;margin:8px 0 0;font-size:13px}.effects-file-button{order:2;align-self:flex-start;margin-top:14px}.effects-file-name{order:3;margin-top:8px;font-size:12px}.effects-settings label{margin:14px 0 6px}.effects-settings>p{min-height:0;margin:8px 0 14px;font-size:13px}.effects-render{width:100%}}


.effects-sped-up .effects-workspace{grid-template-columns:1fr;gap:0;background:#fff;border:1px solid #d5dfff;border-radius:24px;padding:clamp(20px,4vw,40px)}
.effects-sped-up .effects-input,.effects-sped-up .effects-settings{border:0;box-shadow:none;background:transparent;padding:0;min-height:0}
.effects-sped-up .effects-input h2{display:block;font-size:24px;margin:8px 0}
.effects-sped-up .effects-settings h2,.effects-sped-up .effects-settings .effects-step{display:none}
.effects-sped-up .effects-file-button{background:#245bff;color:white;min-height:56px;padding:14px 28px;font-size:17px;margin-top:14px}
.effects-sped-up .effects-file-name{font-size:14px}
.effects-sped-up .effects-settings{margin-top:28px}
.effects-sped-up .effects-settings label{font-size:18px;display:flex;justify-content:space-between}
.effects-sped-up input[type=range]{width:100%;height:32px;accent-color:#245bff}
.effects-sped-up .effects-render{width:100%;min-height:56px;font-size:18px;margin-top:16px}
.effects-sped-up .effects-result[hidden]{display:none}

.effects-sped-up .effects-speed-scale{display:flex;justify-content:space-between;color:#425674;font-size:14px;margin:4px 0 12px}
.effects-sped-up .effects-settings>p{min-height:0;margin:12px 0;font-size:16px}
.effects-sped-up .effects-file-button:hover{background:#1647df;color:#fff}

.effects-live-preview{margin-top:24px;padding:20px;border:1px solid #9aafff;border-radius:16px;background:#f7f9ff;min-width:0}
.effects-preview-heading{display:flex;justify-content:space-between;gap:12px;color:#245bff;font-size:15px}
.effects-live-preview svg{display:block;width:100%;height:96px;margin:12px 0;stroke:#245bff;stroke-width:2}
.effects-live-preview audio{display:block;width:100%;margin-top:16px}
.effects-live-preview p{font-size:14px;margin:12px 0 0;line-height:1.5}

.effects-guide{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:28px;padding-bottom:56px}
.effects-guide article{padding:24px 0 0;background:transparent;border:0;border-top:1px solid #d7e0f4;border-radius:0}
.effects-guide h2,.effects-related h2{font-size:28px;line-height:1.2;margin:0 0 16px;color:#172b55}
.effects-guide p,.effects-related p{color:#425674;line-height:1.75}
.effects-related{padding-bottom:72px}
.effects-related-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;margin-top:24px}
.effects-related-grid>a{display:block;padding:28px;border:1px solid #d7e0f4;border-radius:20px;background:white;text-decoration:none;transition:border-color .15s,box-shadow .15s}
.effects-related-grid>a:hover{border-color:#245bff;box-shadow:0 8px 24px #245bff12}
.effects-related-grid>a:focus-visible{outline:3px solid #245bff;outline-offset:4px}
.effects-related h3{font-size:22px;color:#172b55;margin:0 0 10px}
.effects-related h3 span{color:#245bff}
.effects-related-grid p{margin:0}
@media(max-width:600px){.effects-guide,.effects-related-grid{grid-template-columns:1fr}.effects-guide{gap:16px}.effects-guide article{padding:20px 0 0}.effects-related-grid>a{padding:24px}}

.nightcore-controls{padding:20px;margin-top:24px;border:1px solid #d5dfff;border-radius:18px;background:linear-gradient(130deg,#f4f7ff,#f8f2ff)}
.nightcore-controls label:first-child{margin-top:0}
.nightcore-controls p{font-size:14px;line-height:1.6}

.effects-quick-controls{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0}
.effects-quick-controls button{min-height:44px;padding:10px 16px;border:1px solid #b9c9ff;border-radius:12px;color:#214fae;background:white;font-weight:650;cursor:pointer}
.effects-quick-controls button[aria-pressed=true]{background:#245bff;color:white;border-color:#245bff}
.effects-quick-controls button:focus-visible{outline:3px solid #819bff;outline-offset:3px}
.effects-seek-label{display:flex;justify-content:space-between;gap:12px;color:#425674;font-size:14px}

/* Slowed + Reverb keeps the player and mixing controls side by side. */
.effects-slowed-studio .effects-input h2{font-size:22px}
.effects-slowed-studio .effects-input>p{font-size:14px;margin:8px 0}
.effects-slowed-studio .effects-file-button{min-height:46px;font-size:16px;padding:10px 20px}
.effects-slowed-studio .effects-live-preview svg{cursor:crosshair}
@media(min-width:960px){
.effects-slowed-studio .effects-workspace{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);column-gap:32px;padding:28px}
.effects-slowed-studio .effects-input{grid-column:1/-1;padding-bottom:20px;border-bottom:1px solid #d7e0f4;display:flex;flex-wrap:wrap;align-items:center;gap:12px 20px}
.effects-slowed-studio .effects-input>.effects-step,.effects-slowed-studio .effects-input>h2,.effects-slowed-studio .effects-input>p{display:none}
.effects-slowed-studio .effects-file-button,.effects-slowed-studio .effects-file-name{margin:0}
.effects-slowed-studio .effects-live-preview{align-self:start;margin-top:24px;padding:24px}
.effects-slowed-studio .effects-live-preview svg{height:160px}
.effects-slowed-studio .effects-settings{margin-top:24px}
.effects-slowed-studio .effects-settings>label:first-of-type{margin-top:0}
.effects-slowed-studio .nightcore-controls{margin-top:16px;padding:18px}
}

.audio-settings-fields{border:0;padding:0;margin:0;min-width:0}
.audio-export-options,.audio-local-panel,.audio-batch{margin-top:24px;padding:24px;border:1px solid #d7e0f4;border-radius:18px;background:#fff;color:#172b55}
.audio-export-options select,.audio-trim input,.audio-local-panel input{width:100%;min-height:44px;padding:10px;border:1px solid #b9c9ff;border-radius:10px;background:white;color:#172b55}
.audio-export-options p,.audio-local-panel p,.audio-batch p{line-height:1.6;color:#425674;font-size:15px}
.audio-batch input[type=file]{max-width:100%;display:block}
.audio-local-panel button,.audio-batch button,.audio-export-options button{min-height:44px;margin:6px 8px 6px 0;padding:10px 14px;border:1px solid #b9c9ff;border-radius:12px;background:#fff;color:#214fae;cursor:pointer}
.audio-local-panel button:disabled,.audio-batch button:disabled{opacity:.5;cursor:not-allowed}
.audio-local-panel ul,.audio-batch ul{list-style:none;padding:0}
.audio-local-panel li,.audio-batch li{padding:16px 0;border-bottom:1px solid #d7e0f4;overflow-wrap:anywhere}
.audio-local-panel li strong,.audio-local-panel li span,.audio-batch li strong,.audio-batch li span{display:block}
.audio-local-panel audio{width:100%;margin:16px 0}
.audio-trim{display:grid;gap:8px}
.audio-local-panel input{max-width:400px}
.effects-settings>button:not(.effects-render){min-height:44px;padding:10px 16px;margin-top:10px;border:1px solid #b9c9ff;border-radius:10px;background:#fff;color:#214fae}
.effects-page button:focus-visible,.effects-page select:focus-visible,.effects-page input:focus-visible{outline:3px solid #819bff;outline-offset:3px}
@media(max-width:600px){.audio-local-panel,.audio-batch,.audio-export-options{padding:18px}.audio-local-panel button,.audio-batch button{max-width:100%}}

@media(max-width:600px){
.effects-hero-inner{padding-block:18px 28px}.effects-hero h1{font-size:32px}.effects-lead{font-size:14px;line-height:1.4}
.effects-sped-up .effects-workspace{padding:18px}.effects-sped-up .effects-input h2{font-size:21px;margin:4px 0}
.effects-sped-up .effects-input>p{font-size:12px;line-height:1.4;margin:6px 0}
.effects-sped-up .effects-file-button{min-height:44px;padding:10px 18px;font-size:16px;margin-top:8px}
.effects-sped-up .effects-file-name{font-size:12px;margin-top:6px}
.effects-sped-up .effects-settings{margin-top:16px}.effects-sped-up .effects-settings>label{margin:0 0 6px}
.effects-sped-up .effects-settings>p{font-size:13px;margin:6px 0}.effects-sped-up .effects-speed-scale{font-size:12px;margin:0}
.effects-quick-controls{gap:6px;margin:8px 0}.effects-quick-controls button{min-height:40px;padding:8px 10px;font-size:13px}
.audio-export-options{padding:12px;margin-top:12px}.audio-export-options summary{font-size:14px;cursor:pointer}
.effects-sped-up .effects-render{min-height:48px;margin-top:12px;font-size:16px}
}

/* Speed changer: a focused settings + live-preview workbench. */
.speed-tool-page .effects-hero-inner{padding-top:28px}
.speed-tool-page .effects-hero h1{font-size:clamp(34px,4vw,52px);max-width:none;letter-spacing:-.035em}
.speed-tool-page .effects-lead{max-width:70ch;font-size:17px}
.effects-speed-studio .effects-workspace{gap:24px;padding:24px}
.effects-speed-studio .effects-input{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:12px 24px;padding-bottom:18px;border-bottom:1px solid #d7e0f4}
.effects-speed-studio .effects-input>.effects-step,.effects-speed-studio .effects-input>h2,.effects-speed-studio .effects-input>p{display:none}
.effects-speed-studio .effects-file-button{margin:0;min-height:44px;font-size:16px;padding:10px 18px}
.effects-speed-studio .effects-file-name{margin:0;flex:1;min-width:150px}.effects-speed-studio .effects-file-name strong{display:block;font-size:16px;color:#172b55}
.effects-speed-studio .effects-input.is-dragging{background:#e9f0ff;outline:2px dashed #245bff;outline-offset:6px}
.effects-speed-studio .effects-settings{margin-top:0;grid-column:1;grid-row:2}
.effects-speed-studio .speed-preview-slot{grid-column:2;grid-row:2;min-width:0}
.effects-speed-studio .audio-export-options{padding:12px 0;border:0;border-top:1px solid #d7e0f4;border-radius:0;margin-top:12px}
.effects-speed-studio .audio-export-options>summary{font-weight:700;cursor:pointer}
.effects-speed-studio .audio-export-options>p{font-size:13px;margin:8px 0}
.effects-speed-studio .audio-export-options label{margin:10px 0 6px;font-size:14px}
.effects-speed-studio .audio-trim{margin-top:12px;font-size:14px}.effects-speed-studio .audio-trim summary{cursor:pointer}
.effects-speed-studio .effects-render{margin-top:0;min-height:48px}
.speed-preview,.speed-preview-placeholder{padding:24px;border:1px solid #cfdaff;border-radius:18px;background:linear-gradient(135deg,#f5f8ff,#fff)}
.speed-preview-placeholder{min-height:200px;display:flex;flex-direction:column;justify-content:center;text-align:center;color:#425674}
.speed-preview svg{width:100%;height:100px;stroke-width:2;cursor:crosshair;display:block;margin:16px 0}
.speed-preview .speed-play{min-height:44px;padding:10px 20px;border:0;border-radius:12px;background:#245bff;color:white;font-weight:700;cursor:pointer}
.speed-preview label{display:flex;justify-content:space-between;gap:8px;margin:20px 0 6px;font-size:14px;color:#425674}
.speed-preview input[type=range]{width:100%;accent-color:#245bff;min-height:28px}
.speed-preview audio{width:100%;display:block}
.speed-preview h3{font-size:16px;color:#172b55;margin:24px 0 12px}
.speed-preview p{font-size:14px;line-height:1.6;color:#425674}
.speed-pitch-toggle{display:flex;align-items:center;justify-content:space-between;padding:12px 0;border-top:1px solid #e2e9ff;margin-top:12px!important}
.speed-pitch-toggle input{width:44px;height:24px;accent-color:#245bff;cursor:pointer}
.effects-speed-studio .effects-settings>.audio-settings-fields>p{font-size:14px;line-height:1.5;margin:8px 0}
@media(min-width:761px){.effects-speed-studio .effects-workspace{grid-template-columns:minmax(0,1fr) minmax(0,1.1fr)}}
@media(max-width:760px){
.effects-speed-studio .effects-workspace{grid-template-columns:1fr;gap:18px;padding:18px}
.effects-speed-studio .effects-settings,.effects-speed-studio .speed-preview-slot{grid-column:1;grid-row:auto}
.effects-speed-studio .effects-settings{order:2}.effects-speed-studio .speed-preview-slot{order:3}.effects-speed-studio .effects-input{order:1}
.speed-preview,.speed-preview-placeholder{padding:18px}
.speed-tool-page .effects-lead{font-size:14px}.speed-tool-page .effects-hero-inner{padding-top:18px}
}

.effects-speed-studio .effects-input{flex-direction:row}
.effects-speed-studio .audio-settings-fields>label:first-child{margin-top:0}
.effects-speed-studio .audio-settings-fields>.effects-quick-controls{margin:10px 0}
.effects-speed-studio .audio-settings-fields>.effects-quick-controls button{min-height:40px;padding:8px 12px;font-size:14px}
.speed-original{margin-top:18px;border-top:1px solid #d7e0f4;padding-top:14px}
.speed-original summary{cursor:pointer;font-weight:650;color:#172b55;font-size:14px;margin-bottom:12px}
.speed-pitch-toggle input{appearance:none;flex-shrink:0;border-radius:20px;background:#acb9d1;width:42px!important;height:24px!important;min-height:24px;position:relative}
.speed-pitch-toggle input:before{content:'';position:absolute;width:18px;height:18px;top:3px;left:3px;border-radius:50%;background:white;transition:transform .15s}
.speed-pitch-toggle input:checked{background:#245bff}.speed-pitch-toggle input:checked:before{transform:translateX(18px)}
@media(min-width:761px){.speed-tool-page .effects-hero-inner{padding-top:20px}.speed-tool-page .effects-hero h1{font-size:44px}.effects-speed-studio .effects-workspace{padding:20px;gap:20px}.speed-preview{padding:20px}.speed-preview svg{height:80px;margin:12px 0}.speed-preview p{margin:8px 0}}
@media(max-width:760px){
.effects-speed-studio .speed-preview-slot{order:2}.effects-speed-studio .effects-settings{order:3}
.effects-speed-studio .speed-preview-placeholder{display:none}
.speed-preview svg{height:48px;margin:8px 0}.speed-preview{padding:14px}.speed-preview>.effects-preview-heading{font-size:13px}
.speed-preview>p{display:none}.speed-preview label{margin:10px 0 2px;font-size:12px}.speed-preview .speed-play{min-height:40px;padding:8px 14px;font-size:14px}
.speed-original{margin-top:10px;padding-top:10px}.speed-original summary{margin:0;font-size:13px}.speed-original audio{margin-top:12px}
.effects-speed-studio .effects-file-name{min-width:120px;align-self:center}
}

.speed-tool-page .effects-tool{margin-top:18px}
.effects-speed-studio .effects-input{padding-bottom:12px}
.effects-speed-studio .audio-export-options select{margin-top:10px}
.effects-speed-studio .audio-trim[hidden]{display:none}
@media(min-width:761px){.speed-tool-page .effects-hero-inner{padding-top:16px}.speed-tool-page .effects-hero h1{margin:8px 0;font-size:40px}.speed-tool-page .effects-lead{font-size:16px}}
@media(max-width:760px){.effects-speed-studio .speed-preview-slot:has(.speed-preview-placeholder){display:none}}

/* Button system: three looks site-wide, the same on every page.
   primary: solid blue, radius 12. secondary: pale blue with a border, radius 12.
   quiet: no fill, underlined text, radius 8. Hover, pressed and disabled
   states keep each look's fill. */
.btn,.btn--primary,.btn--secondary,.btn--quiet,.btn--big,.record-btn,.dz-choose,.play-btn,.tool-primary-zone .btn--primary{border-radius:12px}
.btn,.btn--big,.btn--primary,.btn--secondary,.btn--quiet{min-height:44px}
.btn--primary,.tool-primary-zone .btn--primary,.play-btn{background:#2878E8;color:#fff;border:1px solid #2878E8}
.btn--primary:hover,.play-btn:hover{background:#1769D6;color:#fff}
.btn--primary[aria-disabled="true"],.btn--primary:disabled{background:#2878E8;color:#fff;border-color:#2878E8;opacity:.6;transform:none}
.btn--secondary,.record-btn,.dz-choose,.demo-btn{background:#EAF1F9;color:#2F4B6C;border:1px solid #D8E3EF}
.btn--secondary:hover,.record-btn:hover,.dz-choose:hover,.demo-btn:hover{background:#DEEAF7;color:#193D68}
.btn--quiet{background:transparent;border-color:transparent;text-decoration:underline;text-underline-offset:4px;border-radius:8px}
.btn--quiet:hover{background:transparent;border-color:transparent;color:#193D68}
.effects-settings button[aria-pressed="true"]{background:#2878E8;border-color:#2878E8;color:#fff}
.menu-toggle{background:#EAF1F9;border:1px solid #D8E3EF;border-radius:12px}
.tier-cta--soon{border-radius:12px;background:#EAF1F9;color:#2F4B6C;border:1px solid #D8E3EF}
.effects-settings button[aria-pressed="true"],.effects-speed-studio button[aria-pressed="true"],.billing-toggle label,.billing-toggle button{border-radius:8px}
.nav-cta,.tier-cta--free,.tier-cta--paid{background:#2878E8;color:#fff;border:1px solid #2878E8;border-radius:12px;box-shadow:0 4px 14px rgba(40,120,232,.2)}
.nav-cta:hover,.tier-cta--free:hover,.tier-cta--paid:hover{background:#1769D6;color:#fff;filter:none;transform:none}
.effects-render,.effects-result-actions a,.speed-preview .speed-play{background:#2878E8;color:#fff;border:1px solid #2878E8;border-radius:12px}
.effects-render:hover,.effects-result-actions a:hover,.speed-preview .speed-play:hover{background:#1769D6;color:#fff}
.effects-render:disabled{background:#2878E8;border-color:#2878E8;color:#fff;opacity:.6}
.effects-file-button,.effects-sped-up .effects-file-button,.effects-settings>button:not(.effects-render),.audio-local-panel button,.audio-batch button,.audio-export-options button{background:#EAF1F9;color:#2F4B6C;border:1px solid #D8E3EF;border-radius:12px}
.effects-file-button:hover,.effects-sped-up .effects-file-button:hover,.effects-settings>button:not(.effects-render):hover,.audio-local-panel button:hover,.audio-batch button:hover,.audio-export-options button:hover{background:#DEEAF7;color:#193D68}
.effects-input input:focus-visible+.effects-file-button{outline:3px solid #2878E8;outline-offset:3px}
/* Pricing billing toggle: the selected option takes the primary fill. */
.billing-toggle button,.billing-toggle input:checked+label{border-radius:8px}
.billing-toggle input:checked+label,.billing-toggle button[aria-pressed="true"]{background:#2878E8;color:#fff}

/* Home density: the visitor's decisions sit high; depth packs tighter without losing a fact. */
.section--closing{padding-block:44px}
.closing-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px 32px}
.rights-grid{display:grid;gap:2px;margin-top:8px}
.note-cards{display:grid;gap:22px;margin-top:28px}
.effects-home{margin-block:clamp(24px,3vw,40px)}
.stage-figure{margin-top:24px}
.steps-grid{margin-top:28px}
@media(min-width:1021px){.hero-band{padding-block:48px 64px}#how-it-works,#rights-and-limits,#faq{padding-block:56px}}
@media(min-width:761px){
.faq{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:72px}
.faq-item{padding-block:10px}
.faq-item dd{line-height:1.6}
.rights-grid{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:72px}
.note-cards{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:46px}
.effects-home-links{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px}
}
`;
