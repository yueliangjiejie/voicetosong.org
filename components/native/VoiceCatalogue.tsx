import Link from "next/link";

import { VOICE_CATALOGUE } from "@/lib/voices";

/**
 * The library list on /voices/ (PRD mw-2, 2.3): every voice the tool offers,
 * rendered as server HTML so the page's subject is there without JavaScript.
 * Each entry names its source, its licence class, the date that was last
 * checked, and carries a link that opens the home tool on that voice.
 */
export default function VoiceCatalogue() {
  return (
    <div id="voice-list" className="voice-catalogue" data-voice-catalogue>
      <ul className="voice-cards">
        {VOICE_CATALOGUE.map((voice) => (
          <li className="voice-card" id={`voice-${voice.id}`} key={voice.id}>
            <h3>{voice.label}</h3>
            <dl className="voice-card__facts">
              <div>
                <dt>Source</dt>
                <dd>{voice.source}</dd>
              </div>
              <div>
                <dt>Licence class</dt>
                <dd>{voice.licenceLabel}</dd>
              </div>
              <div>
                <dt>Licence checked</dt>
                <dd>
                  <time dateTime={voice.verifiedAt}>{voice.verifiedAt}</time>
                </dd>
              </div>
            </dl>
            <p className="voice-card__note">{voice.note}</p>
            <Link className="btn btn--secondary voice-card__cta" href={`/?voice=${voice.id}#take`}>
              Make a song with this voice
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
