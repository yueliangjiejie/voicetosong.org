import Link from "next/link";

import { VOICE_CATALOGUE, type VoiceEntry } from "@/lib/voices";

/**
 * The library list on /voices/ (PRD mw-2, 2.3): every voice the tool offers,
 * rendered as server HTML so the page's subject is there without JavaScript.
 * Each entry names its source, its licence class, the date that was last
 * checked, and carries a link that opens the home tool on that voice.
 * The three built-in styles share one source and one licence class, so those
 * two facts are stated once for the group instead of on every card.
 */
function cardBody(voice: VoiceEntry, withSourceAndLicence: boolean) {
  return (
    <>
      <dl className="voice-card__facts">
        {withSourceAndLicence ? (
          <>
            <div>
              <dt>Source</dt>
              <dd>{voice.source}</dd>
            </div>
            <div>
              <dt>Licence class</dt>
              <dd>{voice.licenceLabel}</dd>
            </div>
          </>
        ) : null}
        <div>
          <dt>Card last reviewed</dt>
          <dd>
            <time dateTime={voice.verifiedAt}>{voice.verifiedAt}</time>
          </dd>
        </div>
      </dl>
      <p className="voice-card__note">{voice.note}</p>
      {withSourceAndLicence && <Link className="btn btn--secondary voice-card__cta" href={`/?voice=${voice.id}#take`}>
        Make a song with this voice
      </Link>}
    </>
  );
}

export default function VoiceCatalogue() {
  const ownVoices = VOICE_CATALOGUE.filter((voice) => voice.licenceClass === "own-recording");
  const builtinVoices = VOICE_CATALOGUE.filter((voice) => voice.licenceClass === "site-terms");
  const shared = builtinVoices[0];

  return (
    <div className="voice-catalogue" data-voice-catalogue>
      <ul className="voice-cards">
        {ownVoices.map((voice) => (
          <li className="voice-card" id={`voice-${voice.id}`} key={voice.id}>
            <h3>{voice.label}</h3>
            {cardBody(voice, true)}
          </li>
        ))}
      </ul>
      <h3>Unavailable styles</h3>
      {shared ? (
        <dl className="voice-card__facts voice-catalogue__shared">
          <div>
            <dt>Source — {builtinVoices.map((voice) => voice.label).join(", ")}</dt>
            <dd>{shared.source}</dd>
          </div>
          <div>
            <dt>Licence class</dt>
            <dd>{shared.licenceLabel}</dd>
          </div>
        </dl>
      ) : null}
      <ul className="voice-cards">
        {builtinVoices.map((voice) => (
          <li className="voice-card" id={`voice-${voice.id}`} key={voice.id}>
            <h3>{voice.label}</h3>
            {cardBody(voice, false)}
          </li>
        ))}
      </ul>
    </div>
  );
}
