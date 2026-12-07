import fs from 'fs';
import path from 'path';
import { JSDOM } from 'jsdom';
import { fileURLToPath } from 'url';
import { serializeJsonLd } from './json-ld.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DIST_DIR = path.resolve(__dirname, '../dist');
const BASE_PATH = (process.env.BASE_URL || '/').replace(/\/$/, '');
const SITE_URL = (process.env.SITE_URL || '').replace(
  /\/+$/,
  ''
);

const FALLBACK_SOCIAL_IMAGE = '/images/og-tools.png';

function listTopLevelHtml() {
  return fs
    .readdirSync(DIST_DIR)
    .filter((f) => f.endsWith('.html'))
    .map((f) => path.join(DIST_DIR, f));
}

function imageExists(url) {
  if (!url) return true;
  let pathname;
  try {
    pathname = url.startsWith('http') ? new URL(url).pathname : url;
  } catch {
    return true;
  }
  if (!pathname.startsWith('/images/')) return true;
  return fs.existsSync(path.join(DIST_DIR, pathname.replace(/^\//, '')));
}

function fixSocialImages(document) {
  const selectors = ['meta[property="og:image"]', 'meta[name="twitter:image"]'];
  for (const selector of selectors) {
    for (const meta of document.querySelectorAll(selector)) {
      const value = meta.getAttribute('content');
      if (!imageExists(value)) {
        if (SITE_URL) {
          meta.setAttribute('content', `${SITE_URL}${FALLBACK_SOCIAL_IMAGE}`);
        } else {
          meta.remove();
        }
      }
    }
  }
}

function fixApplicationCategory(document) {
  for (const script of document.querySelectorAll(
    'script[type="application/ld+json"]'
  )) {
    let data;
    try {
      data = JSON.parse(script.textContent || '');
    } catch {
      continue;
    }
    if (
      data &&
      (data['@type'] === 'SoftwareApplication' ||
        data['@type'] === 'WebApplication') &&
      data.applicationCategory !== 'UtilitiesApplication'
    ) {
      data.applicationCategory = 'UtilitiesApplication';
      script.textContent = serializeJsonLd(data);
    }
  }
}

function hasLdType(document, typeName) {
  return [
    ...document.querySelectorAll('script[type="application/ld+json"]'),
  ].some((s) => (s.textContent || '').includes(`"${typeName}"`));
}

function injectFaqSchema(document) {
  if (hasLdType(document, 'FAQPage')) return false;
  const items = [];
  for (const details of document.querySelectorAll('details.faq-d')) {
    const summary = details.querySelector('summary');
    const answer = details.querySelector('p');
    if (!summary || !answer) continue;
    const question = summary.textContent.replace(/\s+/g, ' ').trim();
    const answerText = answer.textContent.replace(/\s+/g, ' ').trim();
    if (!question || !answerText) continue;
    items.push({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answerText },
    });
  }
  if (items.length === 0) return false;
  const script = document.createElement('script');
  script.setAttribute('type', 'application/ld+json');
  script.textContent = serializeJsonLd({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items,
  });
  document.body.appendChild(script);
  return true;
}

function injectWebsiteSchema(document) {
  if (!SITE_URL || hasLdType(document, 'WebSite')) return;
  const script = document.createElement('script');
  script.setAttribute('type', 'application/ld+json');
  script.textContent = serializeJsonLd({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Skivlo PDF Tools',
    alternateName: ['Skivlo'],
    url: `${SITE_URL}/`,
  });
  document.body.appendChild(script);
}

function rewriteInternalLinks(document, knownSlugs) {
  for (const link of document.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href');
    if (!href || /^(https?:|\/\/|#|mailto:|tel:|data:)/.test(href)) continue;

    const htmlMatch = href.match(
      /^(?:\.\/|\/)?([a-z0-9][a-z0-9-]{0,64})\.html(#[^#]{0,128})?$/
    );
    if (htmlMatch) {
      if (!knownSlugs.has(htmlMatch[1])) {
        link.removeAttribute('href');
        continue;
      }
      const target =
        htmlMatch[1] === 'index' ? BASE_PATH || '/' : `${BASE_PATH}/${htmlMatch[1]}`;
      link.setAttribute('href', `${target}${htmlMatch[2] || ''}`);
      continue;
    }

    const routeMatch = href.match(/^\/([a-z0-9][a-z0-9-]{0,64})\/?(?:[?#].*)?$/);
    if (!routeMatch) continue;
    const slug = routeMatch[1];
    const isLocale = fs.existsSync(path.join(__dirname, '../public/locales', slug));
    if (!knownSlugs.has(slug) && !isLocale && slug !== 'docs' && slug !== 'blog') {
      link.removeAttribute('href');
    }
  }
}

function rebrandToolPage(document, slug) {
  if (slug === 'licensing') {
    document.title = 'Open Source & Third-Party Licenses | Skivlo PDF Tools';
    const description = document.querySelector('meta[name="description"]');
    if (description) {
      description.setAttribute(
        'content',
        'Open-source licensing information and source-code access for Skivlo PDF Tools.'
      );
    }
    const app = document.querySelector('#app');
    if (app) {
      app.innerHTML = `
        <section class="lp-sec lp-sec--first">
          <div class="lp-frame">
            <div class="lp-head lp-head--center">
              <div>
                <h1 class="lp-h2"><span class="line">Open Source &</span><span class="line dim">Third-Party Licenses</span></h1>
                <p class="lp-head-p">Licensing information for Skivlo PDF Tools.</p>
              </div>
            </div>
            <div class="lp-pad">
              <div class="lp-panel">
                <h2 class="text-2xl font-bold text-white mb-4">Open-source foundation</h2>
                <p class="text-gray-300 mb-4">Skivlo PDF Tools is a modified open-source application distributed under the GNU Affero General Public License v3.0. The corresponding source code, modifications and applicable third-party notices are available in our public repository.</p>
                <p class="mb-6"><a class="text-indigo-400 underline" href="https://github.com/Skivlo/bentopdf/tree/skivlo/product-foundation">View Skivlo source code and license files</a></p>
                <h2 class="text-2xl font-bold text-white mb-4">Third-party components</h2>
                <p class="text-gray-300 mb-4">The application includes third-party libraries and browser-processing components. Each component remains subject to its own license and notices. Review the repository's package metadata and bundled license files before redistributing or incorporating any component.</p>
                <p class="text-gray-400 text-sm">This page is an informational summary, not a separate commercial license grant. The complete license texts and applicable notices take precedence.</p>
              </div>
            </div>
          </div>
        </section>`;
    }
  }
  for (const link of document.querySelectorAll(
    'link[rel="icon"], link[rel="apple-touch-icon"]'
  )) {
    const href = link.getAttribute('href') || '';
    if (!/favicon\.svg(?:$|[?#])/i.test(href)) link.remove();
  }

  for (const link of document.querySelectorAll('link[rel="canonical"]')) {
    if (SITE_URL) {
      link.setAttribute(
        'href',
        slug === 'index' ? `${SITE_URL}/` : `${SITE_URL}/${slug}`
      );
    } else {
      link.remove();
    }
  }

  for (const selector of [
    'meta[property="og:url"]',
    'meta[name="twitter:url"]',
  ]) {
    for (const meta of document.querySelectorAll(selector)) {
      if (SITE_URL) {
        meta.setAttribute(
          'content',
          slug === 'index' ? `${SITE_URL}/` : `${SITE_URL}/${slug}`
        );
      } else {
        meta.remove();
      }
    }
  }

  for (const selector of [
    'meta[property="og:image"]',
    'meta[name="twitter:image"]',
  ]) {
    for (const meta of document.querySelectorAll(selector)) {
      const value = meta.getAttribute('content') || '';
      if (/bentopdf\.com/i.test(value)) {
        if (SITE_URL) {
          meta.setAttribute('content', `${SITE_URL}${FALLBACK_SOCIAL_IMAGE}`);
        } else {
          meta.remove();
        }
      }
    }
  }

  for (const meta of document.querySelectorAll('meta[name="twitter:site"]')) {
    if (/@bentopdf/i.test(meta.getAttribute('content') || '')) meta.remove();
  }

  for (const meta of document.querySelectorAll('meta[name="author"]')) {
    if (/bentopdf/i.test(meta.getAttribute('content') || '')) {
      meta.setAttribute('content', 'Skivlo PDF Tools');
    }
  }

  for (const meta of document.querySelectorAll('meta[property="og:site_name"]')) {
    meta.setAttribute('content', 'Skivlo PDF Tools');
  }

  for (const anchor of document.querySelectorAll('a[href]')) {
    if (/bentopdf\.com/i.test(anchor.getAttribute('href') || '')) {
      anchor.removeAttribute('href');
    }
  }

  for (const script of document.querySelectorAll(
    'script[type="application/ld+json"]'
  )) {
    const source = script.textContent || '';
    if (/bentopdf\.com/i.test(source)) {
      if (!SITE_URL) {
        script.remove();
      } else {
        script.textContent = source.replace(
          /https?:\/\/(?:www\.)?bentopdf\.com/gi,
          SITE_URL
        );
      }
    }
  }

  // Preserve upstream engine attribution when rebranding customer-facing copy.
  const attributionPattern = /BentoPDF's own engine/gi;
  const textWalker = document.createTreeWalker(document.body, 4);
  let textNode;
  while ((textNode = textWalker.nextNode())) {
    if (attributionPattern.test(textNode.nodeValue || '')) {
      textNode.nodeValue = textNode.nodeValue.replace(
        attributionPattern,
        'the upstream open-source Hyper Compress engine'
      );
    }
    attributionPattern.lastIndex = 0;
  }

  document.title = document.title
    .replace(/Skivlo's/g, "Skivlo's")
    .replace(/BentoPDF/gi, 'Skivlo PDF Tools')
    .replace(/Bento PDF/gi, 'Skivlo PDF Tools')
    .replace(/BentoPDF/gi, 'Skivlo PDF Tools')
    .replace(/Bento PDF/gi, 'Skivlo PDF Tools');

  const html = document.documentElement.innerHTML
    .replace(/Skivlo's/g, "Skivlo's")
    .replace(/BentoPDF/gi, 'Skivlo PDF Tools')
    .replace(/Bento PDF/gi, 'Skivlo PDF Tools')
    .replace(/BentoPDF/gi, 'Skivlo PDF Tools')
    .replace(/Bento PDF/gi, 'Skivlo PDF Tools');
  document.documentElement.innerHTML = html;
}

function enhance() {
  if (!fs.existsSync(DIST_DIR)) {
    console.error('enhance-seo-pages: dist not found, run vite build first');
    process.exit(1);
  }
  const files = listTopLevelHtml();
  const knownSlugs = new Set(files.map((f) => path.basename(f, '.html')));

  let faqSchemaCount = 0;
  for (const file of files) {
    const slug = path.basename(file, '.html');
    const dom = new JSDOM(fs.readFileSync(file, 'utf-8'));
    const document = dom.window.document;

    rebrandToolPage(document, slug);
    fixSocialImages(document);
    fixApplicationCategory(document);
    rewriteInternalLinks(document, knownSlugs);

    if (slug === 'index') {
      injectWebsiteSchema(document);
    }

    if (slug !== '404') {
      if (injectFaqSchema(document)) faqSchemaCount++;
    }

    fs.writeFileSync(file, dom.serialize());
    dom.window.close();
  }
  console.log(
    `SEO enhance: ${files.length} pages processed, ${faqSchemaCount} FAQPage schemas added.`
  );
}

enhance();
