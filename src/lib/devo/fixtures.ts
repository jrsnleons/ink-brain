// Small hand-written fixtures that mimic the markup of devo.livingwordnra.com (placeholder text only).

export const ID_TODAY = "164421594332429_1000000000000002";
export const ID_PAST = "164421594332429_1000000000000001";

export function devoPage(opts: { id?: string; title?: string; date?: string; ref?: string } = {}): string {
  const id = opts.id ?? ID_TODAY;
  const title = opts.title ?? "A WIDE SPACE";
  const date = opts.date ?? "2026-12-06";
  const ref = opts.ref ?? "Psalms 119:41-48";
  return `<!DOCTYPE html><html><head><title>${title}</title>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Living Word NRA"}]}</script>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"BlogPosting","headline":"${title}","datePublished":"${date}T12:00:00.000Z","keywords":"devotional, Bible reflection, ${ref}","mainEntityOfPage":{"@type":"WebPage","@id":"https://devo.livingwordnra.com/d/${id}"}}</script>
</head><body><article aria-labelledby="dev-title"><header>
<h1 class="r-title" id="dev-title">${title}</h1>
<p class="r-meta tnum"><span>${ref}</span><span aria-hidden="true">·</span><span>2<!-- --> min read</span></p></header>
<div class="r-read">
<section class="x" aria-labelledby="s-passage"><h2 id="s-passage">The Passage</h2><p class="r-verse"><span class="r-num">41</span>Site verse text that must be ignored.</p></section><hr/>
<section aria-labelledby="s-questions"><h2 id="s-questions">Reflect &amp; Apply</h2><ol>
<li class="r-q"><span class="r-num" aria-hidden="true">1<!-- -->.</span>What does the psalmist ask for?</li>
<li class="r-q" data-block="REFLECTION:1"><span class="r-num" aria-hidden="true">2<!-- -->.</span>What does God&#x27;s word mean to you &amp; why?</li>
</ol></section><hr/>
<section aria-labelledby="s-word"><h2 id="s-word">Today’s Word</h2>
<p data-block="EXPOSITION:0">First   paragraph with &quot;quotes&quot; and&nbsp;a gap.</p>
<p data-block="EXPOSITION:1"><button type="button" class="inline">Psalms 119</button> is a <em>long</em> song &mdash; really.</p>
</section><hr/>
<section aria-labelledby="s-prayer"><h2 id="s-prayer">Prayer</h2><p class="italic">Lord, thank you. Amen.</p></section>
</div></article></body></html>`;
}

/** Attribute order flipped, no JSON-LD: date comes from the header's calendar link. */
export const DEVO_NO_LD = `<html><body><header><a href="/archive" aria-label="Sunday, December 6, 2026. Open the calendar of all devotionals.">x</a></header>
<h1 id='dev-title' class=t>Plain Title</h1><p class="r-meta"><span>John 3:16-4:2</span></p>
<section aria-labelledby="s-questions"><ol><li>Only question?</li></ol></section>
<section id="s-word"><p>Just one paragraph.</p></section></body></html>`;

export function archivePage(): string {
  return `<html><body><h2 id="month-h" class="font-r-serif">December 2026</h2>
<ol aria-label="December 2026"><li aria-hidden="true"></li>
<li><a class="r-lift" href="/d/${ID_PAST}"><span class="tnum">5</span><span class="sr-only md:not-sr-only">GRACE &amp; PEACE</span></a></li>
<li><a class="r-lift" href="/d/${ID_TODAY}"><span class="tnum">6<svg><path d="M1"/></svg></span><span class="sr-only">A WIDE SPACE</span></a></li>
<li><a href="/archive?month=2026-11"></a></li><li></li></ol></body></html>`;
}
