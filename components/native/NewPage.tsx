import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import ContentSections, { PageIntro, loadContent } from "./ContentSections";
import { ProofreaderTool } from "./ProofreaderTool";

/** Essay proofreader landing page: paste a paragraph, read each fix with its
 *  reason, download the clean text. The tool sits directly under the H1 hint
 *  so the first action is the one the page promises. */
export default async function NewPage() {
  const content = await loadContent("new-page", "/new-page/");
  const ui = uiStringsFor(siteConfig.language);
  return (
    <>
      <SiteHeader config={siteConfig} currentPath="/new-page/" />
      <main id="main" className="ap-page ap-new-page">
        <PageIntro content={content} page="new-page" />
        <section className="ss-section ap-tool" aria-label="Essay proofreader">
          <div className="ap-tool-wrap">
            <div id="proofreader" className="ap-tool-anchor">
              <ProofreaderTool strings={ui} />
            </div>
          </div>
        </section>
        <ContentSections page="new-page" content={content} />
        <section className="ss-section ss-band ap-simple-closing">
          <div className="ss-container">
            <h2>Run your own paragraph again</h2>
            <p>Take the next paragraph of your essay through the same check — free, in this browser, nothing uploaded.</p>
            <a className="ss-primary" href="#proofreader">Proofread my essay</a>
            <p className="ap-inline-links">Related: <a href="/academic-proofreader/">What an academic proofreader can and cannot check</a> · <a href="/methodology/">How the rules are tested</a> · <a href="/pricing/">Plans</a></p>
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
