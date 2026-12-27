# Being found

How a page gets into Google, what shows when somebody shares a link, and what to do if the site moves.

| file | what it does |
|---|---|
| `site.config.mjs` | the site's address. The only place it's written down |
| `src/layouts/Base.astro` | the head of every page: title, description, canonical link, link preview, schema.org data |
| `scripts/sitemap.mjs` | after the build, lists every page that has a canonical link in `dist/sitemap.xml`, and writes `robots.txt` |
| `scripts/og.mjs` | draws the link preview pictures in `public/og/` |
| `src/lib/written.js` | counts how much of a course is written, for every label that says so |
| `scripts/check-links.mjs` | fails the build if a page can't be found (below) |

## Adding a page

A lesson, problem or capstone stage needs nothing extra. It gets everything from its frontmatter, and one field is there for search engines:

```yaml
title: Two clocks for a letter
topic: "the APB bus explained"   # optional
summary: A CPU has one way out and a chip has dozens of things to reach...
```

Our titles are written to make somebody curious. Nobody types them into Google, though. `topic` is what they do type, and it goes after the title in the browser tab and in search results: "Two clocks for a letter: the APB bus explained". Leave it out when the title already says it, like "Metastability: the flip-flop that can't decide". Only name what the page really teaches. On a debugging problem, never let it give the bug away.

`summary` is the description under the title in search results.

A page of its own (`src/pages/`) passes the same things to `Base`: `title`, `headline` (the whole title for search, if `title` is too short), `description`, and `crumbs` for the pages above it. Add `noindex` to a page that makes no sense to land on, like the board loader.

After the build, `npm run test:links` stops on a page that

- no other page links to,
- has the same title or description as another page,
- has no canonical link, isn't in the sitemap, or names a preview picture that isn't there.

## How much of a course is written

An item in `src/data/courses.js` with an `href` is written, and one without is planned. The labels on the home page, the courses page, each course page and the roadmaps are all counted from that. `tests/courses.test.js` checks that every `href` has a page and that every lesson file has an `href`, so there's no label to remember to change. A course with no lessons is also left out of the course list we give to Google.

## Link previews

`npm run build && npm run preview`, then `node scripts/og.mjs` draws `chiplore.png` and a picture for each course from the site itself. Add a course's slug to draw only that one: `node scripts/og.mjs http://localhost:4321/Chiplore/ fpga`. Lessons use their course's picture. A course without one gets the general picture. The daily bug has [its own](daily-bug.md#the-link-picture).

## Structured data

Only what Google still shows, as of December 2026: [breadcrumbs](https://developers.google.com/search/docs/appearance/structured-data/breadcrumb) on every page below another one, and the [course list](https://developers.google.com/search/docs/appearance/structured-data/course) on `/courses/` with a `Course` on each course page. It needs three courses or more. The home page has a `WebSite` with our name. Practice problems, FAQ and learning videos had their own formats and Google has dropped them, so don't add those.

## Things that only work with a domain of our own

The site sits in a folder of `siliconbeast.github.io`, and Google treats two things as belonging to the whole host:

- [`robots.txt`](https://developers.google.com/crawling/docs/robots-txt/create-robots-txt) is only read at the root of a host. Ours is written, but nobody reads it at `/Chiplore/robots.txt`. No robots.txt means everything may be crawled, so nothing is blocked. The sitemap has to be sent in by hand, once.
- The [site name](https://developers.google.com/search/docs/appearance/site-names) above a result can't be set for a folder.

## Moving to another address

1. Change `SITE_URL` in `site.config.mjs`. Everything follows: links, sitemap, previews, the offline copy, and `/Chiplore/` links inside lessons (`src/lib/links.js`). Tried in December 2026 with a made-up domain: every internal link still worked.
2. A few browser tests spell out `/Chiplore/`: `grep -rn "/Chiplore/" e2e`. So does the first line of `README.md`.
3. Set the custom domain under Settings → Pages in the repository. GitHub then sends visitors on from the old address.
4. Add the new address in Search Console and send in its sitemap.

Two things don't move. Progress is kept in the browser for one address, so students start again from nothing. And somebody who has been here before has the old site saved for offline use, whose worker can't update itself through a redirect, so they may keep seeing the old copy. Both are good reasons to move before there are many students. If there already are, deploy once more at the old address first, with a worker that unregisters itself.

## Search Console

[Search Console](https://search.google.com/search-console) shows which pages Google has and what people typed to find them. It needs the owner's Google account.

1. Add a property, pick **URL prefix**, and enter the address in `site.config.mjs`.
2. Pick **HTML tag** to verify, and put the tag it gives you in the head in `Base.astro`. (Not the HTML file: the link check would take it for a page.)
3. Under **Sitemaps**, send in `sitemap.xml`.
4. Paste the home page and `/courses/` into the box at the top and press **Request indexing**.

New pages take days to weeks to show up.
