# @indieexplainer — Day 2 scripts (draft, for Hirendra's approval)

Prepared 2026-12-10 ~06:30 Asia/Katmandu. Follows the locked production system
(`~/workspace/indieexplainer/production-system.md`): 6 scenes x ~10s, 9:16,
dark navy, English top pill label, Hindi subtitles in a black pill (Roman Hindi,
two chunks per scene, as in `DeleteReel.tsx`), hook -> 4 fact scenes -> twist +
comment question. Nothing here is approved to publish — each final reel still
needs Hirendra's approval.

Topics are Day 2 from `~/workspace/indieexplainer/topic-calendar-30days.md`.
Note: Day 1's other two slots (UPI fail; free app) have no finished reel on file
yet — only the Day 1 phone-delete reel was built — so confirm whether these
Day 2 scripts are next, or Day 1 slots 1 and 3 come first.

---

## Reel 1 — Bank & Security: Hacker encrypted data chura ke kya karega?

**Caption:** Hacker ne encrypted data chura liya — ab kya? Asli sach ye hai ki
strong encryption ke saamne chori ka data aksar bekaar hota hai, jab tak key
haath na lage. Aapka data safe hai ya nahi — ye key par depend karta hai.
Aapne kabhi apna password leak hone ki khabar suni hai? Comment mein batao!
#CyberSecurity #DataPrivacy #Hacking #TechFacts #IndieExplainer

| Scene | Top pill label | Subtitle chunk 1 | Subtitle chunk 2 |
|---|---|---|---|
| 1 HOOK | HACKER NE DATA CHURA LIYA! | Hacker ne company ka encrypted data chura liya — | ab woh iska karega kya? |
| 2 | ENCRYPTION = LOCKED BOX | Encrypted data matlab taala laga hua box hai — | andar kya hai, bina chaabi ke dikhta hi nahi. |
| 3 | WITHOUT KEY, IT'S USELESS | Agar encryption strong hai aur key safe hai, | toh chori ka data hacker ke liye bekaar hai. |
| 4 | THE REAL DANGER: THE KEY | Asli khatra tab hai jab key bhi saath mein chori ho, | ya password kamzor ho. |
| 5 | RANSOM, NOT READING | Isiliye hacker aksar data padhta nahi, | wapas karne ke paise maangta hai — use kehte hain ransomware. |
| 6 TWIST | AAPKA DATA SAFE HAI? | Strong password aur two-factor authentication hi | aapki chaabi ko safe rakhta hai. Aap 2FA use karte ho? Comment karo! |

Fact check notes: properly encrypted data (e.g. AES-256) without the key is
practically unreadable; attackers monetise breaches mainly via ransom/extortion
or by finding keys/weak credentials. The script says "aksar bekaar" (often
useless), not "always" — keep that wording.

---

## Reel 2 — Science in Daily Life: Train late kyun hoti hai — asli system

**Caption:** Train late hoti hai toh sirf driver ki galti nahi hoti — peeche
poora ek system hai. Ek train late ho, toh uske peeche wali saari trains late
ho jaati hain. Aapki train kabhi kitni late hui hai? Comment mein batao!
#IndianRailways #Train #Science #DailyLife #IndieExplainer

| Scene | Top pill label | Subtitle chunk 1 | Subtitle chunk 2 |
|---|---|---|---|
| 1 HOOK | TRAIN PHIR LATE? | Aapki train phir se 2 ghante late — | kya driver so gaya tha? |
| 2 | ONE TRACK, MANY TRAINS | Ek hi track par peeche-peeche kai trains chalti hain — | aage wali ruki, toh peeche wali bhi rukegi. |
| 3 | THE CASCADE EFFECT | Ek train 10 minute late hui, | toh uske peeche ki har train late hoti chali jaati hai. |
| 4 | FOG: THE WINTER ENEMY | Sardi mein kohra itna ghana hota hai, | ki signal dikhta nahi — train ko slow chalna padta hai. |
| 5 | FREIGHT GETS PRIORITY? | Kai baar maal-gaadi ya VIP train ko pehle raasta milta hai, | aur passenger train ko side wali line par rokna padta hai. |
| 6 TWIST | SYSTEM, NOT ONE PERSON | Toh train late hone ke peeche ek driver nahi, | poora network hota hai. Aapki sabse late train kaunsi thi? Comment karo! |

Fact check notes: cascading delays, winter fog in north India, single-line
sections, freight/VIP precedence and maintenance blocks are all real,
documented causes of Indian Railways delays. Scene 5 is phrased as "kai baar"
(often), not a universal rule.

---

## Reel 3 — How Things Work: Vending machine nakli note kaise pehchanti hai?

**Caption:** Vending machine mein nakli note daalo toh woh turant wapas kar
deti hai — kaise? Machine note ko sirf dekhti nahi, uski roshni, syahi aur
size bhi jaanchti hai. Aapne kabhi machine ko note wapas karte dekha hai?
#HowThingsWork #VendingMachine #Technology #IndieExplainer

| Scene | Top pill label | Subtitle chunk 1 | Subtitle chunk 2 |
|---|---|---|---|
| 1 HOOK | NAKLI NOTE? NO ENTRY! | Vending machine mein nakli note daalo, | toh machine turant wapas kar deti hai — kaise? |
| 2 | UV LIGHT CHECK | Pehle machine note par UV roshni daalti hai — | asli note par chhupe hue nishan chamak uthte hain. |
| 3 | MAGNETIC INK TEST | Asli note ki syahi mein magnetic gun hote hain, | machine unhe pehchan leti hai. |
| 4 | SIZE AND THICKNESS | Machine note ki lambai, chaudai aur motai bhi naapti hai — | ek millimetre ka farak bhi pakda jaata hai. |
| 5 | INFRARED SCAN | Aakhir mein infrared scan se note ki tasveer | asli note se milayi jaati hai. |
| 6 TWIST | HUMAN EYES VS MACHINE | Machine ek second mein woh sab jaanch leti hai, | jo hum aankhon se nahi dekh paate. Aapko kabhi nakli note mila hai? Comment karo! |

Fact check notes: currency validators commonly use UV, magnetic-ink, infrared
and dimensional (size/thickness) checks. Wording stays generic ("machine
jaanchti hai") rather than naming one brand's mechanism.

---

## Next step for Hirendra
Approve / edit these 3 scripts (or say Day 1 slots 1–3 first). After approval,
each reel still needs its 6 scenes generated in the Remotion/Three.js pipeline
with Orus Hindi narration — note the Orus voice lock-in decision is still
pending from yesterday, and Facebook Page linking is still pending for
cross-posting.
