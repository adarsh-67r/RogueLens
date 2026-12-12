import Link from "next/link";
import { Container } from "./container";
import { DotWordmark } from "./dot-wordmark";
import { GITHUB_URL, LICENSE_URL, TEAM_NAME } from "./links";
import { styles } from "./styles";

export function Footer() {
  return (
    <footer className="border-t border-border">
      <Container className="max-w-[1280px] pb-8 pt-16">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <p className="text-2xl font-medium tracking-tight text-foreground">See it catch a rogue agent.</p>
          <Link href="/app" className={styles.btnPrimary}>
            Open console
          </Link>
        </div>

        <div className="py-12">
          <DotWordmark />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
          <p className="text-sm text-subtle">
            {TEAM_NAME ? `Built by ${TEAM_NAME} for` : "Built for"} Code Relay 5.0, IIT Bhubaneswar. All demo data is synthetic.
          </p>
          <div className="flex gap-6">
            {[["/docs", "Docs"], ["/security", "Security"], ["/status", "Status"]].map(([href, label]) => (
              <Link key={href} href={href} className={styles.link}>
                {label}
              </Link>
            ))}
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className={styles.link}>
              GitHub
            </a>
            <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer" className={styles.link}>
              Apache-2.0 license
            </a>
          </div>
        </div>
      </Container>
    </footer>
  );
}
