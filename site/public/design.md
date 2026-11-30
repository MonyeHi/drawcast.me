---
name: drawcast-design
description: "The design rules for drawcast.me: a logo, a GitHub link, a full-screen video, a language switch and one button, plus a ranking game."
---

# Drawcast design

The home page shows five things and nothing else:

1. **The logo.** It is at the top left and links to the page in the current language.
2. **A link to GitHub.** It is plain text at the top right.
3. **The video.** Drawcast's own marketing video, as large as the window allows.
4. **A language switch.** English at `/`, Chinese at `/zh`. Each language has its own video, text and address.
5. **One button.** It copies a prompt that tells a visitor's coding agent to install the Drawcast skill from GitHub.

Do not add a visible headline, a menu, more sections or more links to the home page. If something new seems necessary, improve the video instead.

## The board

- The page is the same white as the video, so together they look like one whiteboard. Do not add a frame, shadow, gradient or decoration.
- The home page fills the window without scrolling. Only a window under 300px tall scrolls.
- The logo and GitHub link sit above the video. The controls sit below it. Nothing covers it. On a phone, the button spans the width and sits above the language switch.

## Game

At `/game`, visitors rank videos that different AI models made about the same topic. It's in English, and it uses the same header, colours and type as the home page, without the footer. It can scroll. Its styles are in `/game/game.css`.

- The start screen has a title, one line of text, the button and the length of the game.
- Visitors pick the better of two videos until every video is ranked. New videos play one after the other, and two never play at once. A gold outline shows which one is playing.
- The models stay hidden until the ranking is final, then they're revealed from last place to first. File names and the page must not give them away. Their names are only in `/game/reveal.json`, which loads at the reveal.
- Nothing is saved, so refreshing starts a new game.
- Gold is for the main buttons, progress, the video that's playing and the winner. Other buttons are white.

## Colour and type

| Colour | Value | Its job |
| --- | --- | --- |
| Board | `#fff` | The page |
| Horn | `oklch(20% 0.028 282)` | Text, outlines and the chosen language |
| Pale lavender | `oklch(93% 0.012 292)` | The other language when the pointer is over it |
| Fur | `oklch(97% 0.009 292)` | Text on horn |
| Gold | `oklch(86% 0.165 88)` | The main buttons, the stripes in the logo, focus on horn, and progress, playing and the winner in the game |

The logo is three gold stripes with a thin horn outline, next to `drawcast` in Sansita 800. The stripes come from the markings on the maker's character. Other text is Onest 600, with the device's own font for Chinese. Corners are 12px and outlines are 2px. The favicon is a gold V on azure, from the same markings. Never draw the character.

## Behaviour

- The video starts with sound and always has controls. Browsers often block sound on a first visit. If they do, or with reduced motion, the video waits for the visitor to press play. It never starts muted.
- The button says **Copy prompt to install the skill**. The prompt says only `Install skill from` and the skill's GitHub address. After copying, it says what to do next for four seconds. If the browser blocks copying, it shows the prompt so the visitor can copy it. It never claims to have copied when it has not.
- The languages are real links, so they work without JavaScript. Without JavaScript, the prompt appears in place of the button.
- Controls are at least 44px tall with a 3px focus ring. The page has a heading for screen readers, and the result of copying is announced.

## Search and AI assistants

- Each language has its own title, description, share image, canonical address and `hreflang` links.
- Structured data describes Drawcast and that language's video, and includes a transcript of what the video says. It must never claim anything the product or video does not support.
- At `/`, requests for HTML get the page. Markdown, plain text and other requests get `llms.txt`.

## Videos

Videos keep Drawcast's whiteboard look: a white background, handwriting and Excalidraw's colours. Choose a subject that looks hard but makes sense once it moves. Check every fact and cite research only for what it found.
