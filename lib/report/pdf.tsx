import "server-only";
import React from "react";
import {
  Document, Page, View, Text, Image, Link, Font, StyleSheet, Svg, Defs, LinearGradient, Stop, Rect, renderToBuffer,
} from "@react-pdf/renderer";
import * as A from "./brand-assets";
import { PROVINCES, REPORT_YEAR, type ProvinceCode } from "./options";
import type { ProducerInput, ReportContent } from "./types";

// ---------- Brand tokens (from the Ai Insurance Organization 2026 brand system) ----------
const C = {
  millerDarkest: "#011326",
  navy700: "#050F2E",
  navy500: "#0A1F5C",
  navy300: "#5A6FA3",
  navy100: "#D4DAEA",
  canvas: "#F2F7FC",
  rose900: "#681C3F",
  rose500: "#EA3F74",
  rose100: "#FBDCE6",
  grey900: "#3A3F4A",
  grey700: "#7A7F88",
  grey500: "#A5A9B2",
  grey300: "#E2E4EA",
  grey100: "#F7F8FA",
  white: "#FFFFFF",
};

let fontsReady = false;
function registerFonts() {
  if (fontsReady) return;
  Font.register({
    family: "Roboto",
    fonts: [
      { src: A.ROBOTO_300, fontWeight: 300 },
      { src: A.ROBOTO_400, fontWeight: 400 },
      { src: A.ROBOTO_400_ITALIC, fontWeight: 400, fontStyle: "italic" },
      { src: A.ROBOTO_500, fontWeight: 500 },
      { src: A.ROBOTO_700, fontWeight: 700 },
    ],
  });
  Font.register({
    family: "RobotoCondensed",
    fonts: [
      { src: A.ROBOTO_CONDENSED_400, fontWeight: 400 },
      { src: A.ROBOTO_CONDENSED_700, fontWeight: 700 },
    ],
  });
  // Keep words whole. The default hyphenation splits words mid-line.
  Font.registerHyphenationCallback((w) => [w]);
  fontsReady = true;
}

const s = StyleSheet.create({
  page: { fontFamily: "Roboto", fontSize: 10, color: C.grey900, backgroundColor: C.white, paddingTop: 72, paddingBottom: 64, paddingHorizontal: 54, lineHeight: 1.5 },
  // Running header and footer on interior pages
  header: { position: "absolute", top: 26, left: 54, right: 54, flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: C.grey300 },
  headerLogo: { width: 92, height: 30, objectFit: "contain" },
  headerMeta: { fontSize: 8, color: C.grey700, letterSpacing: 0.8, textTransform: "uppercase" },
  footer: { position: "absolute", top: 752, left: 54, right: 54, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: C.grey700 },

  eyebrow: { fontSize: 8, fontWeight: 700, letterSpacing: 1.4, textTransform: "uppercase", color: C.navy300, marginBottom: 6 },
  h2: { fontFamily: "RobotoCondensed", fontWeight: 700, fontSize: 26, lineHeight: 1.1, color: C.millerDarkest, letterSpacing: -0.3, marginBottom: 8 },
  lede: { fontSize: 11.5, fontWeight: 300, color: C.grey900, lineHeight: 1.55, marginBottom: 18, maxWidth: 440 },
  section: { marginBottom: 26 },

  // Issues
  issue: { flexDirection: "row", paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.grey300 },
  issueNum: { width: 34, fontFamily: "RobotoCondensed", fontWeight: 700, fontSize: 20, color: C.navy500, lineHeight: 1 },
  issueBody: { flex: 1 },
  issueTitle: { fontSize: 12, fontWeight: 700, color: C.millerDarkest, marginBottom: 3 },
  issueWhy: { marginTop: 5, fontSize: 9.5, color: C.navy500, fontWeight: 500 },
  cite: { fontSize: 7, color: C.navy300 },

  // Overlooked coverages table
  tHead: { flexDirection: "row", backgroundColor: C.canvas, paddingVertical: 7, paddingHorizontal: 10, borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  th: { fontSize: 7.5, fontWeight: 700, letterSpacing: 0.9, textTransform: "uppercase", color: C.grey900 },
  tRow: { flexDirection: "row", paddingVertical: 9, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: C.grey300 },
  c1: { width: "26%", paddingRight: 10 },
  c2: { width: "34%", paddingRight: 10 },
  c3: { width: "40%" },
  covName: { fontWeight: 700, color: C.millerDarkest },
  assume: { fontStyle: "italic", color: C.grey900 },

  // Claim cards
  card: { backgroundColor: C.canvas, borderRadius: 10, padding: 14, marginBottom: 10 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 },
  cardTitle: { fontSize: 12, fontWeight: 700, color: C.millerDarkest, flex: 1, paddingRight: 10 },
  badge: { fontSize: 7, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase", paddingVertical: 3, paddingHorizontal: 7, borderRadius: 99 },
  kv: { flexDirection: "row", marginTop: 5 },
  k: { width: 92, fontSize: 7.5, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase", color: C.grey700, paddingTop: 1.5 },
  v: { flex: 1 },

  // Recommended coverages
  recRow: { flexDirection: "row", alignItems: "flex-start", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.grey300 },
  chip: { width: 84, marginRight: 12 },
  chipText: { fontSize: 7, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase", paddingVertical: 3, paddingHorizontal: 8, borderRadius: 99, textAlign: "center" },
  recName: { fontWeight: 700, color: C.millerDarkest },

  q: { flexDirection: "row", marginBottom: 6 },
  qMark: { width: 16, color: C.rose500, fontWeight: 700 },

  // CTA panel
  cta: { backgroundColor: C.millerDarkest, borderRadius: 14, padding: 22, marginTop: 8, flexDirection: "row" },
  ctaAccent: { width: 4, backgroundColor: C.rose500, borderRadius: 2, marginRight: 16 },
  ctaH: { fontFamily: "RobotoCondensed", fontWeight: 700, fontSize: 20, color: C.white, lineHeight: 1.15, marginBottom: 6 },
  ctaP: { color: C.canvas, fontSize: 10, marginBottom: 12, lineHeight: 1.5 },
  ctaLine: { color: C.white, fontSize: 10.5, fontWeight: 500, marginBottom: 2 },
  ctaLink: { color: C.white, textDecoration: "none" },

  srcItem: { flexDirection: "row", marginBottom: 5, fontSize: 8 },
  srcNum: { width: 22, color: C.navy300, fontWeight: 700 },
  disclaimer: { marginTop: 18, padding: 12, borderWidth: 1, borderColor: C.grey300, borderRadius: 8, fontSize: 8, color: C.grey900, lineHeight: 1.5 },
});

function Cite({ ids }: { ids: number[] }) {
  if (!ids.length) return null;
  return <Text style={s.cite}>{"  "}[{ids.join(", ")}]</Text>;
}

const PRIORITY: Record<string, { label: string; bg: string; fg: string }> = {
  core: { label: "Core", bg: C.navy500, fg: C.white },
  recommended: { label: "Recommended", bg: C.navy100, fg: C.navy700 },
  consider: { label: "Consider", bg: C.grey100, fg: C.grey900 },
};

export type ReportPdfProps = {
  content: ReportContent;
  sector: string;
  specialty: string;
  province: ProvinceCode;
  producer: ProducerInput;
  preparedFor?: string;
  preparedOn?: Date;
};

export function ReportDocument({ content, sector, specialty, province, producer, preparedFor, preparedOn = new Date() }: ReportPdfProps) {
  const where = PROVINCES[province];
  const industry = specialty || sector;
  const firstName = producer.name.split(" ")[0] || producer.name;
  const dateStr = preparedOn.toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric", timeZone: "America/Toronto" });

  type Issue = ReportContent["issues"][number];
  type Gap = ReportContent["overlookedCoverages"][number];
  type Claim = ReportContent["claimExamples"][number];
  type Rec = ReportContent["recommendedCoverages"][number];

  const issue = (it: Issue, i: number) => (
    <View key={i} style={s.issue} wrap={false}>
      <Text style={s.issueNum}>{String(i + 1).padStart(2, "0")}</Text>
      <View style={s.issueBody}>
        <Text style={s.issueTitle}>{it.title}</Text>
        <Text>{it.detail}<Cite ids={it.sourceIds} /></Text>
        <Text style={s.issueWhy}>Why it matters: {it.whyItMatters}</Text>
      </View>
    </View>
  );
  const gapRow = (c: Gap, i: number) => (
    <View key={i} style={s.tRow} wrap={false}>
      <Text style={[s.c1, s.covName]}>{c.coverage}</Text>
      <Text style={[s.c2, s.assume]}>{c.commonAssumption}</Text>
      <Text style={s.c3}>{c.reality}</Text>
    </View>
  );
  const claim = (c: Claim, i: number) => {
    const reported = c.kind === "reported";
    return (
      <View key={i} style={s.card} wrap={false}>
        <View style={s.cardTop}>
          <Text style={s.cardTitle}>{c.title}</Text>
          <Text style={[s.badge, reported ? { backgroundColor: C.navy500, color: C.white } : { backgroundColor: C.white, color: C.grey900, borderWidth: 1, borderColor: C.grey300 }]}>
            {reported ? "Reported case" : "Illustrative scenario"}
          </Text>
        </View>
        <Text>{c.whatHappened}<Cite ids={c.sourceIds} /></Text>
        <View style={s.kv}><Text style={s.k}>Cost or outcome</Text><Text style={s.v}>{c.cost}</Text></View>
        <View style={s.kv}><Text style={s.k}>Coverage</Text><Text style={s.v}>{c.coverageThatResponds}</Text></View>
      </View>
    );
  };
  const rec = (r: Rec, i: number) => {
    const p = PRIORITY[r.priority] ?? PRIORITY.consider;
    return (
      <View key={i} style={s.recRow} wrap={false}>
        <View style={s.chip}><Text style={[s.chipText, { backgroundColor: p.bg, color: p.fg }]}>{p.label}</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={s.recName}>{r.coverage}</Text>
          <Text>{r.reason}</Text>
        </View>
      </View>
    );
  };

  const Chrome = () => (
    <>
      <View style={s.header} fixed>
        <Image src={A.LOGO_DARK} style={s.headerLogo} />
        <Text style={s.headerMeta}>{REPORT_YEAR} industry report  |  {industry}  |  {where}</Text>
      </View>
      <View style={s.footer} fixed>
        <Text>Prepared by {producer.name}{producer.phone ? `  |  ${producer.phone}` : ""}  |  {producer.email}</Text>
        <Text fixed render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
      </View>
    </>
  );

  return (
    <Document title={`${REPORT_YEAR} industry report: ${industry}, ${where}`} author={`${producer.name}, Ai Insurance Organization`} subject="Industry risk briefing" creator="Ai Insurance Organization">
      {/* ---------- Cover ---------- */}
      <Page size="LETTER" style={{ fontFamily: "Roboto", backgroundColor: C.millerDarkest, color: C.white }}>
        <Svg style={{ position: "absolute", top: 0, left: 0 }} width={612} height={792} viewBox="0 0 612 792">
          <Defs>
            {/* Nightfall: AI Navy to Miller Darkest to Electric Plum */}
            <LinearGradient id="nightfall" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#0A1F5C" />
              <Stop offset="0.58" stopColor="#031927" />
              <Stop offset="1" stopColor="#430522" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="612" height="792" fill="url(#nightfall)" />
        </Svg>
        <View style={{ paddingHorizontal: 54, paddingTop: 54, flex: 1 }}>
          <Image src={A.LOGO_WHITE} style={{ width: 168, height: 55, objectFit: "contain" }} />
          <View style={{ marginTop: 150 }}>
            <Text style={{ fontSize: 9, fontWeight: 700, letterSpacing: 1.8, textTransform: "uppercase", color: C.navy100, marginBottom: 14 }}>
              {industry}  |  {where}
            </Text>
            <Text style={{ fontFamily: "RobotoCondensed", fontWeight: 700, fontSize: 58, lineHeight: 1.0, letterSpacing: -0.8, color: C.white }}>
              Your <Text style={{ color: C.rose500 }}>{REPORT_YEAR}</Text>
            </Text>
            <Text style={{ fontFamily: "RobotoCondensed", fontWeight: 700, fontSize: 58, lineHeight: 1.0, letterSpacing: -0.8, color: C.white }}>industry report.</Text>
            <Text style={{ marginTop: 22, fontSize: 15, fontWeight: 300, color: C.canvas, lineHeight: 1.4, maxWidth: 420 }}>{content.headline}</Text>
            {preparedFor ? (
              <Text style={{ marginTop: 14, fontSize: 10.5, color: C.navy100 }}>Prepared for {preparedFor}  |  {dateStr}</Text>
            ) : (
              <Text style={{ marginTop: 14, fontSize: 10.5, color: C.navy100 }}>{dateStr}</Text>
            )}
          </View>
        </View>
        {/* Producer card */}
        <View style={{ marginHorizontal: 54, marginBottom: 54, padding: 18, borderRadius: 12, backgroundColor: "rgba(242,247,252,0.08)", borderWidth: 1, borderColor: "rgba(242,247,252,0.16)", flexDirection: "row" }}>
          <View style={{ width: 3, backgroundColor: C.rose500, borderRadius: 2, marginRight: 14 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 7.5, fontWeight: 700, letterSpacing: 1.4, textTransform: "uppercase", color: C.navy100, marginBottom: 5 }}>Your broker</Text>
            <Text style={{ fontSize: 15, fontWeight: 700, color: C.white }}>{producer.name}</Text>
            {producer.title ? <Text style={{ fontSize: 9.5, color: C.canvas, marginTop: 1 }}>{producer.title}, Ai Insurance Organization</Text> : <Text style={{ fontSize: 9.5, color: C.canvas, marginTop: 1 }}>Ai Insurance Organization</Text>}
          </View>
          <View style={{ alignItems: "flex-end", justifyContent: "flex-end" }}>
            {producer.phone ? <Text style={{ fontSize: 10.5, color: C.white, fontWeight: 500 }}>{producer.phone}</Text> : null}
            <Link src={`mailto:${producer.email}`} style={{ fontSize: 10.5, color: C.white, textDecoration: "none", marginTop: 2 }}>{producer.email}</Link>
            <Link src="https://getcertain.ca" style={{ fontSize: 9, color: C.navy100, textDecoration: "none", marginTop: 2 }}>getcertain.ca</Link>
          </View>
        </View>
      </Page>

      {/* ---------- Interior ---------- */}
      <Page size="LETTER" style={s.page} wrap>
        <Chrome />

        {/* Each section keeps its heading on the same page as its first item. */}
        <>
          <View wrap={false}>
            <Text style={s.eyebrow}>The year ahead</Text>
            <Text style={s.h2}>What is changing for {industry.toLowerCase()} in {REPORT_YEAR}</Text>
            <Text style={s.lede}>{content.summary}</Text>
            {content.issues.slice(0, 1).map(issue)}
          </View>
          {content.issues.slice(1).map((it, i) => issue(it, i + 1))}
        </>

        <>
          <View wrap={false} style={{ marginTop: 26 }}>
            <Text style={s.eyebrow}>Easy to miss</Text>
            <Text style={s.h2}>Coverages businesses often forget</Text>
            <Text style={s.lede}>Most gaps show up at claim time, not at renewal. These are the ones that catch owners in your industry off guard.</Text>
            <View style={s.tHead}>
              <Text style={[s.th, s.c1]}>Coverage</Text>
              <Text style={[s.th, s.c2]}>What owners assume</Text>
              <Text style={[s.th, s.c3]}>What actually happens</Text>
            </View>
            {content.overlookedCoverages.slice(0, 1).map(gapRow)}
          </View>
          {content.overlookedCoverages.slice(1).map((c, i) => gapRow(c, i + 1))}
        </>

        <>
          <View wrap={false} style={{ marginTop: 26 }}>
            <Text style={s.eyebrow}>Claims in practice</Text>
            <Text style={s.h2}>How losses play out</Text>
            {content.claimExamples.slice(0, 1).map(claim)}
          </View>
          {content.claimExamples.slice(1).map((c, i) => claim(c, i + 1))}
        </>

        <>
          <View wrap={false} style={{ marginTop: 26 }}>
            <Text style={s.eyebrow}>Recommended program</Text>
            <Text style={s.h2}>Coverages to review for your business</Text>
            <Text style={s.lede}>A starting point, ordered by priority. The right limits and wording depend on your contracts, revenue, people and assets.</Text>
            {content.recommendedCoverages.slice(0, 2).map(rec)}
          </View>
          {content.recommendedCoverages.slice(2).map((r, i) => rec(r, i + 2))}
        </>

        <View style={{ marginTop: 26 }} wrap={false}>
          <Text style={s.eyebrow}>Questions worth asking</Text>
          {content.conversationStarters.map((q, i) => (
            <View key={i} style={s.q}><Text style={s.qMark}>{i + 1}.</Text><Text style={{ flex: 1 }}>{q}</Text></View>
          ))}
          <View style={s.cta}>
            <View style={s.ctaAccent} />
            <View style={{ flex: 1 }}>
              <Text style={s.ctaH}>Want a second set of eyes on your program?</Text>
              <Text style={s.ctaP}>{firstName} can walk through your current policies against this report and show you where the gaps are. No cost, no obligation.</Text>
              <Text style={s.ctaLine}>{producer.name}</Text>
              {producer.phone ? <Text style={s.ctaLine}>{producer.phone}</Text> : null}
              <Link src={`mailto:${producer.email}`} style={[s.ctaLine, s.ctaLink]}>{producer.email}</Link>
            </View>
          </View>
        </View>

      </Page>

      {/* ---------- Sources and disclaimer ---------- */}
      <Page size="LETTER" style={s.page} wrap>
        <Chrome />
        <View>
          <Text style={s.eyebrow}>Sources</Text>
          <Text style={[s.h2, { fontSize: 18 }]}>Where this comes from</Text>
          {content.sources.length ? (
            content.sources.map((src) => (
              <View key={src.id} style={s.srcItem} wrap={false}>
                <Text style={s.srcNum}>[{src.id}]</Text>
                <View style={{ flex: 1 }}>
                  <Text>{src.title}. {src.publisher}, {src.published}.</Text>
                  <Link src={src.url} style={{ color: C.navy500, textDecoration: "none" }}>{src.url}</Link>
                </View>
              </View>
            ))
          ) : (
            <Text style={{ fontSize: 8.5 }}>No published sources were cited. Items in this report are general industry knowledge.</Text>
          )}
          <View style={s.disclaimer}>
            <Text style={{ fontWeight: 700, marginBottom: 3 }}>General information, not coverage advice</Text>
            <Text>
              This report gives general information about risks in your industry. It is not advice about your insurance, and it does not change, extend or confirm any policy. How a claim is handled depends on the actual policy wording, limits, exclusions and the insurer. Claim examples marked "illustrative" are realistic scenarios, not real events. Sources were checked when the report was prepared on {dateStr} and may change. Talk to a licensed broker before you make coverage decisions. Ai Insurance Organization, getcertain.ca.
            </Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}

export async function renderReportPdf(props: ReportPdfProps): Promise<Buffer> {
  registerFonts();
  return renderToBuffer(<ReportDocument {...props} />);
}

export function reportFileName(industry: string, province: string, producerName: string) {
  const slug = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${REPORT_YEAR}-industry-report-${slug(industry)}-${province.toLowerCase()}-${slug(producerName)}.pdf`;
}
