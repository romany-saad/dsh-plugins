// The Updates half of the Board tab: threads the agent writes for a user who
// is not following the chat, with quick replies, and the Unattended switch.
// An import-free module (client/build.mjs inlines it); React and the host's
// components come in through makeUpdates.
/**
 * The mask of the light, the topmost layer first: a faint glow just inside the edge, the edge itself (padding box less content
 * box, so it has the card's own corners), a glow just outside it. Each glow is four strips and four corners. DSH's corners are
 * a little squarer than a circle's: --g is the radius of the circle that runs through their middle.
 */
const lightRim = (alpha, inside) => {
  const corner = 'calc(var(--g) + 7px)', long = 'calc(100% - 2*var(--g) - 14px)', deep = inside ? '4px' : '5px'
  const near = inside ? '7px' : '1px', far = 'calc(100% - ' + near + ')'
  const strip = (to, at, size) => 'linear-gradient(to ' + to + ',transparent,rgb(0 0 0/' + alpha + ')) ' + at + '/' + size + ' no-repeat border-box add'
  const fade = inside ? 'transparent calc(var(--g) - 4.5px),rgb(0 0 0/' + alpha + ') var(--g),transparent calc(var(--g) + 1px)' : 'rgb(0 0 0/' + alpha + ') calc(var(--g) + 1px),transparent calc(var(--g) + 6px)'
  return [
    strip(inside ? 'top' : 'bottom', '50% ' + near, long + ' ' + deep), strip(inside ? 'bottom' : 'top', '50% ' + far, long + ' ' + deep),
    strip(inside ? 'left' : 'right', near + ' 50%', deep + ' ' + long), strip(inside ? 'right' : 'left', far + ' 50%', deep + ' ' + long),
    ...[['0 0', '100% 100%'], ['100% 0', '0 100%'], ['0 100%', '100% 0'], ['100% 100%', '0 0']].map(([at, centre]) => 'radial-gradient(circle at ' + centre + ',' + fade + ') ' + at + '/' + corner + ' ' + corner + ' no-repeat border-box add'),
  ]
}
/**
 * The light that travels round the border of a card with the agent: four soft spots in the Chrome icon's colours, one after the
 * other on the border's own path (so they follow the corners at an even pace) and close enough to run into each other. Only the
 * spots move, each a layer of its own; the glow is in the mask, which never changes. Without the CSS it needs, or with less motion
 * asked for, the blue border stays still.
 */
const LIGHT_CSS = [
  '.dshc-light{--r:var(--dsw-radius-md,8px);--g:var(--r);--in:.22;--out:.38;display:none;position:absolute;inset:-7px;padding:1px;border:6px solid transparent;border-radius:calc(var(--r) + 6px);overflow:clip;overflow-clip-margin:border-box;pointer-events:none;opacity:.88;container-type:size;mask:'
    + [...lightRim('var(--in)', true), 'linear-gradient(#000 0 0) content-box exclude', 'linear-gradient(#000 0 0) padding-box add', ...lightRim('var(--out)', false)].join(',') + '}',
  '.dshc-light i{--u:min(1px,(100cqw + 100cqh)/500);position:absolute;width:calc(var(--u)*244);height:calc(var(--u)*244);background:radial-gradient(closest-side,var(--c) 22%,transparent);offset-path:padding-box;offset-rotate:0deg;will-change:transform,opacity;'
    + 'animation:dshc-light 6s linear infinite,dshc-drift var(--drift) ease-in-out infinite alternate,dshc-breathe var(--breathe) ease-in-out infinite alternate,dshc-stretch 7.3s ease-in-out infinite alternate;animation-composition:replace,add,replace,add;animation-delay:calc(var(--n)*-1.7s)}',
  // Each colour drifts and breathes at its own pace, and the whole light stretches and shrinks by 12 % around its middle:
  // half-periods that fit neither each other nor the round. --d is a spot's place from the middle; at every extreme the spots
  // keep their order and still overlap. From the tail to the front: red, yellow, green, blue. Each is drawn over the one
  // behind it, so red and yellow have more room in front. --u is 1 px, and less on a card under 1000 px round, so that the
  // light never meets its own tail.
  ...[['#ff0f1c', '#ff2638', '4.9s', '3.3s'], ['#ffb300', '#ffd21f', '3.1s', '2.3s'], ['#00b341', '#2bf06e', '4.3s', '3.7s'], ['#1a6dff', '#4d9aff', '3.7s', '2.9s']].map(([light, dark, drift, breathe], i) => {
    const spot = '.dshc-light i:nth-child(' + (i + 1) + ')'
    return spot + '{--c:' + light + ';--d:calc(var(--u)*' + [-149, -42, 59, 149][i] + ');--drift:' + drift + ';--breathe:' + breathe + '}body[data-ds-dark-theme] ' + spot + '{--c:' + dark + '}'
  }),
  '@supports (corner-shape:superellipse(1.5)){.dshc-light{--g:round(var(--r)*.75,1px)}}',
  'body[data-ds-dark-theme] .dshc-light{--in:.3;--out:.52}',
  '@keyframes dshc-light{from{offset-distance:var(--d)}to{offset-distance:calc(100% + var(--d))}}',
  '@keyframes dshc-drift{from{offset-distance:calc(var(--u)*-13)}to{offset-distance:calc(var(--u)*13)}}',
  '@keyframes dshc-breathe{from{opacity:.8;transform:scale(.92)}to{opacity:1;transform:scale(1.1)}}',
  '@keyframes dshc-stretch{from{offset-distance:calc(var(--d)*-.12);transform:scale(.88)}to{offset-distance:calc(var(--d)*.12);transform:scale(1.12)}}',
  '@supports (offset-path:padding-box) and (mask-composite:exclude) and (animation-composition:add){@media (prefers-reduced-motion:no-preference){.dshc-light{display:block}}}',
].join('\n')

/**
 * The card with the agent is a pane of blue glass: a layer of its own behind the text (.dshc-glass), clipped to the card's corners.
 * From the top down: the rim, which catches the light at the top and is darker at the bottom (::after); a sheen that crosses the
 * pane slantwise, in px so that it looks the same on a short and a tall card; a pool of deeper blue; a glow from inside; and the
 * tint, deepest at the top. What is set into the pane (your messages, the reply box, a command, code) is a lighter pane. No
 * backdrop-filter: the page behind is plain. Each theme has its own numbers. Solid blue when less transparency or forced
 * colours are asked for.
 *
 * The sheen, the pool and the glow wander slowly back and forth. Each is a gradient drawn once and only moved. Across
 * (translate) and up and down (transform) take times that fit neither each other nor the light's 6 s, so no path repeats. A card
 * starts somewhere else than the next (--n). With less motion asked for they stay where they are, without the pool.
 */
const GLASS_CSS = [
  '.dshc-up[data-with-agent]{--t1:20%;--t2:9%;--t3:16%;--tint:#2f74ff;--inner:rgb(120 180 255/.16);--deep:rgb(70 130 255/.11);--sheen:.75;--rim:rgb(255 255 255/.95);--foot:rgb(40 100 220/.28);--halo:rgb(70 130 255/.10);--drop:rgb(40 100 230/.22);--pane:linear-gradient(rgb(255 255 255/.85),rgb(255 255 255/.55));--edge:rgb(50 110 230/.28);'
    + '--dshc-err:color-mix(in srgb,var(--dsw-alias-state-error-primary) 68%,var(--dshc-p));--dshc-s:color-mix(in srgb,var(--dsw-alias-label-secondary) 70%,var(--dshc-p));position:relative;isolation:isolate;overflow:visible;border-color:color-mix(in srgb,var(--dshc-info) 55%,transparent)}',
  'body[data-ds-dark-theme] .dshc-up[data-with-agent]{--dshc-err:color-mix(in srgb,var(--dsw-alias-state-error-primary) 48%,var(--dshc-p));--t1:34%;--t2:17%;--t3:24%;--inner:rgb(70 140 255/.20);--deep:rgb(4 10 40/.34);--sheen:.09;--rim:rgb(200 225 255/.42);--foot:rgb(0 0 0/.45);--halo:rgb(90 150 255/.14);--drop:rgb(30 90 255/.28);--pane:linear-gradient(rgb(190 215 255/.17),rgb(190 215 255/.09));--edge:rgb(190 215 255/.26)}',
  '.dshc-glass,.dshc-glass::after{position:absolute;inset:0;border-radius:inherit;pointer-events:none}',
  '.dshc-glass{z-index:-1;overflow:clip;container-type:size;box-shadow:0 3px 9px -1px var(--drop);background:linear-gradient(170deg,color-mix(in srgb,var(--tint) var(--t1),transparent),color-mix(in srgb,var(--tint) var(--t2),transparent) 55%,color-mix(in srgb,var(--tint) var(--t3),transparent))}',
  '.dshc-glass::after{content:"";box-shadow:inset 0 1px 0 var(--rim),inset 0 -1px 0 var(--foot),inset 0 0 16px var(--halo)}',
  '.dshc-glass i{position:absolute}',
  '.dshc-glass i:nth-child(1){left:calc(85% - 420px);top:calc(100% - 160px);width:840px;height:320px;background:radial-gradient(closest-side,var(--inner),transparent)}',
  '.dshc-glass i:nth-child(2){display:none;left:calc(35% - 380px);top:calc(40% - 210px);width:760px;height:420px;background:radial-gradient(closest-side,var(--deep),transparent)}',
  // 140 px wider to the left than the card, so that the lower end of the slant never shows the layer's edge.
  '.dshc-glass i:nth-child(3){inset:0 0 0 -140px;background:linear-gradient(115deg,transparent 167px,rgb(255 255 255/var(--sheen)) 277px,rgb(255 255 255/calc(var(--sheen)*.35)) 333px,transparent 343px,transparent 361px,rgb(255 255 255/calc(var(--sheen)*.5)) 371px,transparent 427px)}',
  '.dshc-up[data-with-agent] .dshc-uphd{background:none;border-color:var(--edge)}.dshc-up[data-with-agent] .dshc-with{color:color-mix(in srgb,var(--dshc-info) 50%,var(--dshc-p))}',
  '.dshc-up[data-with-agent] :is(.dshc-upm[data-from=user]:not([data-claim]),textarea,.dshc-cmd,.dshc-upm :not(pre)>code){background:var(--pane) border-box}',
  '.dshc-up[data-with-agent] :is(.dshc-upm[data-from=user]:not([data-claim]),.dshc-upm :not(pre)>code){box-shadow:inset 0 0 0 .5px var(--edge)}',
  '.dshc-up[data-with-agent] :is(textarea,.dshc-cmd){border-color:var(--edge)}.dshc-up[data-with-agent] textarea::placeholder{color:var(--dshc-s)}',
  '@keyframes dshc-glass{from{opacity:0}}@keyframes dshc-across{from{translate:var(--x0)}to{translate:var(--x1)}}@keyframes dshc-down{from{transform:translateY(var(--y0))}to{transform:translateY(var(--y1))}}',
  '@media (prefers-reduced-motion:no-preference){.dshc-glass{animation:dshc-glass .2s ease-out}'
    + '.dshc-glass i{will-change:transform,translate;animation:dshc-across var(--tx) cubic-bezier(.37,0,.63,1) calc(var(--n)*-7.3s) infinite alternate,dshc-down var(--ty) cubic-bezier(.37,0,.63,1) calc(var(--n)*-4.1s) infinite alternate}'
    + '.dshc-glass i:nth-child(1){--x0:8cqw;--x1:-62cqw;--y0:0px;--y1:max(-55cqh,-260px);--tx:17s;--ty:23s}'
    + '.dshc-glass i:nth-child(2){display:block;--x0:-25cqw;--x1:45cqw;--y0:max(-30cqh,-160px);--y1:min(45cqh,220px);--tx:21s;--ty:14s}'
    + '.dshc-glass i:nth-child(3){--x0:-60px;--x1:130px;--tx:19s;--ty:1s;animation-name:dshc-across}}',
  '@media (prefers-reduced-transparency:reduce),(forced-colors:active){.dshc-glass{background:color-mix(in srgb,var(--dshc-info) 10%,var(--dshc-l0));box-shadow:none}.dshc-glass::after,.dshc-glass i,.dshc-glass i:nth-child(2){display:none}.dshc-up[data-with-agent]{--pane:var(--dshc-l0)!important}}',
  // Forced colours would also paint the light's transparent frame.
  '@media (forced-colors:active){.dshc-up .dshc-light{display:none}}',
].join('\n')

/**
 * Where the light is, is a share of the way round, so it would jump when the card grows (a message comes in) or the sidebar is
 * dragged. This moves it on or back in its round, before the page is drawn, so that it stays on the spot of the edge where it was.
 */
export function holdLight(el) {
  if (!el || typeof ResizeObserver === 'undefined') return undefined
  let w = el.offsetWidth
  let h = el.offsetHeight
  const observer = new ResizeObserver(() => {
    const [w0, h0] = [w, h]
    w = el.offsetWidth
    h = el.offsetHeight
    if ((w === w0 && h === h0) || !w0 || !w) return
    const [round0, round] = [2 * (w0 + h0), 2 * (w + h)]
    for (const a of el.getAnimations({ subtree: true })) {
      if (a.animationName !== 'dshc-light') continue
      const { progress, duration } = a.effect.getComputedTiming()
      // The middle of the light, from the top left corner clockwise: on the top, right, bottom or left edge.
      const at = progress * round0
      const to = at < w0 ? at : at < w0 + h0 ? at + w - w0 : at < 2 * w0 + h0 ? at + 2 * (w - w0) + h - h0 : at + round - round0
      const time = a.currentTime + (to / round - progress) * duration
      a.currentTime = time < 0 ? time + duration : time
    }
  })
  observer.observe(el)
  return () => observer.disconnect()
}

export const UPDATES_CSS = [
  '.dshc-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 12px;padding:8px 12px}',
  '.dshc-switch{display:inline-flex;align-items:center;gap:8px;font-size:12px;line-height:16px;color:var(--dshc-s);white-space:nowrap}',
  '.dshc-switch[data-on]{color:var(--dshc-p);font-weight:500}',
  '.dshc-n{margin-left:5px;color:var(--dshc-warn);font-weight:500}.dshc-n.dshc-nq{color:var(--dshc-s);font-weight:400}[data-updates-badge]{margin:0}',
  '.dshc-uptools{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;padding:8px 12px 0}',
  '.dshc-bgroup{display:flex;flex-direction:column;gap:8px}.dshc-bgroup+.dshc-bgroup{margin-top:12px}',
  // With the agent: the words say it, in DSH's info blue, beside a still mark, as the card's light already moves.
  '.dshc-with{display:inline-flex;align-items:center;gap:6px;min-height:26px;padding-right:2px;font-size:12px;line-height:16px;font-weight:500;color:color-mix(in srgb,var(--dshc-info) 70%,var(--dshc-p));white-space:nowrap}',
  // In the queue nothing is being worked on yet: still, and in no colour of its own.
  '.dshc-queued{display:inline-flex;align-items:center;gap:8px;min-height:26px;padding-right:2px;font-size:12px;line-height:16px;white-space:nowrap}.dshc-queued-w{display:inline-flex;align-items:center;gap:5px;font-weight:500;color:var(--dshc-s)}.dshc-upnote.dshc-upquiet{color:var(--dshc-s)}.dshc-unsent{display:block;text-align:right;color:var(--dshc-warn)}',
  '.dshc-tag-info [data-state=ongoing]{flex:none;color:inherit}',
  '.dshc-tag-info{gap:5px;color:color-mix(in srgb,var(--dshc-info) 70%,var(--dshc-p));background:color-mix(in srgb,var(--dshc-info) 12%,transparent)}',
  '.dshc-upacts{display:flex;gap:6px}',
  '.dshc-upnote{margin:0;padding:0 10px 10px;font-size:12px;line-height:16px;color:var(--dshc-warn)}',
  '.dshc-up .dshc-cmd{margin:0 10px 10px}',
  '.dshc-upm[data-from=user][data-claim]{padding:0;background:none;color:var(--dshc-s)}.dshc-upm[data-claim] *{font-size:12px;line-height:16px}',
  '.dshc-up:focus{outline:2px solid var(--dshc-info);outline-offset:1px}',
  '.dshc-ups{display:flex;flex-direction:column;gap:8px;padding:8px 12px 12px}',
  '.dshc-up{border:.5px solid var(--dsw-alias-border-l3,var(--dshc-border));border-radius:var(--dsw-radius-md,8px);overflow:hidden}',
  '.dshc-up[data-waiting]{border-color:var(--dshc-warn-mark)}',
  '.dshc-uphd{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;align-items:start;padding:8px 8px 8px 10px;background:var(--dshc-l1);border-bottom:1px solid var(--dshc-border)}',
  GLASS_CSS,
  LIGHT_CSS,
  '.dshc-upt{font-weight:500;overflow-wrap:anywhere}',
  '.dshc-upid{color:var(--dshc-s);font-weight:400;margin-right:6px}',
  '.dshc-upmeta{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:0 6px;font-size:12px;line-height:16px;color:var(--dshc-s)}',
  '.dshc-uplink{padding:0;border:0;background:none;font:inherit;color:var(--dshc-s);text-decoration:underline;cursor:pointer;text-align:left}',
  '.dshc-upms{display:flex;flex-direction:column;gap:10px;padding:10px}',
  '.dshc-upm{--dsh-content-font-size:13px;--dsh-content-font-size-secondary:12px;overflow-wrap:anywhere;font-size:13px;line-height:20px}.dshc-uptext{white-space:pre-wrap}',
  '.dshc-upm[data-from=user]{align-self:flex-end;max-width:85%;padding:6px 10px;border-radius:var(--dsw-radius-md,8px);background:var(--dshc-l2)}',
  '.dshc-upm *{font-size:13px;line-height:20px}.dshc-upm code,.dshc-upm code *{font-size:12px}',
  '[data-updates-strip] .dshc-go{height:auto;line-height:16px;padding:0 6px}',
  '.dshc-upold{align-self:flex-start}',
  '.dshc-upq{display:flex;flex-wrap:wrap;gap:6px;padding:0 10px 10px}',
  '.dshc-upq .dshc-btn{height:auto;min-height:26px;padding:4px 10px;white-space:normal;text-align:left;line-height:16px}',
  '.dshc-upq .dshc-btn[data-suggested]{border-color:var(--dshc-info)}',
  '.dshc-upq small{font-size:11px;font-weight:400;color:var(--dshc-s)}',
  '.dshc-upf{display:flex;align-items:flex-end;gap:6px;padding:0 10px 10px}',
  '.dshc-upf textarea{flex:1 1 auto;min-width:0;min-height:28px;max-height:160px;resize:none;field-sizing:content;padding:4px 8px;border-radius:var(--dsw-radius-sm,6px);border:.5px solid var(--dsw-alias-border-l3,var(--dshc-border));background:var(--dshc-l0);color:var(--dshc-p);font:inherit;font-size:13px;line-height:18px}',
  '.dshc-upf .dshc-btn{height:28px}',
  '.dshc-uperr{margin:0;padding:0 10px 10px;font-size:12px;line-height:16px;color:var(--dshc-err)}',
  '.dshc-reply{display:flex;flex-direction:column;align-items:flex-end;gap:6px}',
  '.dshc-reply-w{max-width:min(calc(var(--dsh-chat-content-width,748px)*.702),82%);min-width:0}',
  '.dshc-reply-b{overflow-wrap:anywhere;text-align:left}',
  '.dshc-reply-h{display:block;padding:0 0 4px;border:0;background:none;font:inherit;font-size:var(--dsh-content-font-size-secondary,13px);line-height:20px;color:var(--dsw-alias-label-secondary);text-align:left;cursor:pointer}',
  '.dshc-reply-h:hover{text-decoration:underline}',
  '.dshc-reply-t{white-space:pre-wrap}',
  '.dshc-reply-at{padding-right:4px;font-size:13px;line-height:24px;color:var(--dsw-alias-label-tertiary)}',
  '.dshc-sig{display:flex;justify-content:flex-end}',
  '.dshc-sig button{display:inline-flex;align-items:center;gap:6px;max-width:82%;padding:3px 10px;border:.5px solid var(--dsw-alias-border-l3);border-radius:999px;corner-shape:round;background:none;font:inherit;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);cursor:pointer}',
  '.dshc-sig button:hover{background:var(--dsw-alias-interactive-bg-hover)}',
  '.dshc-sig svg{flex:none;color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 80%,var(--dsw-alias-label-primary))}.dshc-sig[data-action=reopened] svg{color:inherit}',
  '.dshc-sig span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  // A command and its run: one box, the run's head and output under the command.
  '.dshc-cmdbox{margin:0 10px 10px;border:1px solid var(--dshc-border);border-radius:8px;overflow:hidden;background:var(--dshc-l2)}.dshc-up .dshc-cmdbox .dshc-cmd{margin:0;border:0;border-radius:0;background:none;padding:6px 6px 6px 10px}.dshc-runc{min-width:0}.dshc-runc code{display:block}.dshc-runb{display:flex;gap:4px}.dshc-play{min-width:26px;height:24px;padding:0 5px;justify-content:center}.dshc-word{display:inline-block;max-width:100%;text-indent:0}.dshc-runc code,.dshc-rd pre code{display:block;counter-reset:dshc-line}.dshc-line{display:block;min-height:18px;padding-left:2ch;text-indent:-2ch}.dshc-line[data-numbered]{position:relative;padding-left:3ch;text-indent:0;counter-increment:dshc-line}.dshc-line[data-numbered]::before{content:counter(dshc-line);position:absolute;left:0;width:2ch;text-align:right;color:var(--dshc-s);opacity:.75}',
  '.dshc-runn{display:flex;gap:6px;margin:0;padding:6px 10px;border-top:1px solid var(--dshc-border);font-size:12px;line-height:18px;color:var(--dshc-s)}.dshc-runn svg{flex:none;margin-top:2px}',
  '.dshc-runo{border-top:1px solid var(--dshc-border);background:var(--dshc-l0)}.dshc-runh{display:flex;align-items:center;gap:6px;min-height:34px;padding:4px 6px 4px 10px;font-size:12px;line-height:18px;color:var(--dshc-s)}.dshc-runh b{font-weight:500;color:var(--dshc-p)}.dshc-runh>:last-child{flex:none;max-width:50%;margin-left:auto}.dshc-runh>span:nth-of-type(2){min-width:0;overflow-wrap:anywhere}.dshc-runh svg{flex:none}.dshc-runs{text-align:right}',
  '.dshc-runo pre,.dshc-rd pre{margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:18px;white-space:pre-wrap;overflow-wrap:anywhere}.dshc-rd pre code{font:inherit}.dshc-runo pre{padding:0 10px 8px;max-height:300px;overflow-y:auto;color:var(--dshc-s)}.dshc-runm{margin:0 10px 4px;font-size:12px;color:var(--dshc-s)}',
  '.dshc-runok,.dshc-runbad,.dshc-runoff{display:inline-flex}.dshc-runok,.dshc-sig .dshc-runok svg{color:var(--dshc-ok-mark,var(--dsw-alias-state-success-primary))}.dshc-runbad,.dshc-sig .dshc-runbad svg{color:var(--dsw-alias-state-error-primary)}.dshc-runoff,.dshc-sig .dshc-runoff svg{color:var(--dsw-alias-label-secondary)}',
  '.dshc-up[data-with-agent] .dshc-cmdbox{background:var(--pane) border-box;border-color:var(--edge)}.dshc-up[data-with-agent] .dshc-cmdbox :is(.dshc-runo,.dshc-cmd){background:none}',
  '.dshc-rd{font-size:14px;line-height:22px}.dshc-rd pre{max-height:34vh;overflow-y:auto;padding:10px 12px;border-radius:8px;background:var(--dshc-l2);border:1px solid var(--dshc-border)}.dshc-rd h4{margin:14px 0 2px;font-size:13px;line-height:20px;font-weight:500;color:var(--dshc-s)}.dshc-rd p,.dshc-rd ul{margin:0;overflow-wrap:anywhere}.dshc-rd ul{padding-left:18px}.dshc-rd b{font-weight:500;color:var(--dshc-p)}.dshc-rd :is(.dshc-rdw,.dshc-rdwarn){display:flex;gap:6px;margin-top:8px;font-size:13px;line-height:20px;color:var(--dshc-s)}.dshc-rd .dshc-rdwarn{margin:0 0 10px;color:var(--dshc-warn)}.dshc-rd svg{flex:none;margin-top:3px}.dshc-rd .dshc-rdn{margin-top:2px;font-size:13px;color:var(--dshc-s)}',
  '.dshc-done-h{display:flex;align-items:center;gap:4px;padding:4px 0;border:0;background:none;font:inherit;font-size:12px;font-weight:500;color:var(--dshc-s);cursor:pointer}',
].join('\n')

const MARKDOWN_LABELS = { code: { copyLabel: 'Copy', copiedLabel: 'Copied' } }

/** A reply sent from Updates, read back from the message the agent got (replyPrompt in lib/updates.js); null for any other text. */
export function parseReply(text) {
  const m = /^My reply to update (U\d+) \("([^\n]*)"\):\n\n([^]*)\n\n\((?:Answer in that thread|Before this turn ends)[^\n]*\)$/.exec(text)
  return m ? { id: m[1], title: m[2], text: m[3] } : null
}
/**
 * Claims the user's messages that parse() reads, as DSH's own question replies are claimed, so they draw as a card in the chat.
 * parse takes the message's text and returns the card's data, or null for any other message.
 */
export function messageCard(kind, parse) {
  const read = (event) => (event.type === 'user/message' && event.surfaceOp === 'append' && event.data.source?.kind === 'user' && event.data.content?.length === 1 && event.data.content[0].type === 'text'
    ? parse(event.data.content[0].text) : null)
  return {
    kind,
    target: 'chat',
    match: (event) => (read(event) ? { id: String(event.data.id), role: 'start', exclusive: true } : null),
    start: (_context, { event }) => ({ seq: event.seq, time: event.time, ...read(event) }),
    update: (context) => context.state,
    buildViewNode: (context) => {
      if (context.state === undefined) return null
      const { seq, ...data } = context.state
      const location = context.start?.location ?? { kind: 'unresolved' }
      return { key: context.key, kind, id: context.id, target: 'chat', anchorSeq: seq, location,
        groupTree: location.kind === 'step' && location.step.step === 1 ? 'exchange' : 'input', visibility: 'visible', data }
    },
  }
}
export const REPLY_NODE = 'cockpit-update-reply'
export const replyDefinition = messageCard(REPLY_NODE, parseReply)

/** A resolved or reopened thread (claimMessage and signalMessage in lib/updates.js), drawn as one line in the chat. */
export const SIGNAL_NODE = 'cockpit-update-signal'
export const signalDefinition = {
  ...replyDefinition,
  kind: SIGNAL_NODE,
  match: (event) => (event.type === 'user/message' && event.surfaceOp === 'append' && event.data.source?.kind === SIGNAL_NODE ? { id: String(event.data.id), role: 'start', exclusive: true } : null),
  start: (_context, { event }) => ({ seq: event.seq, time: event.time, id: event.data.source.update, title: event.data.source.title, action: event.data.source.action, ...(event.data.source.action === 'ran' ? { run: event.data.source.state, code: event.data.source.code } : {}) }),
  buildViewNode: (context) => {
    const node = replyDefinition.buildViewNode(context)
    return node && { ...node, kind: SIGNAL_NODE }
  },
}

/** What the agent gets from Updates, as one line for DSH's list of queued messages; null for any other text. */
export function queueLine(text) {
  const reply = parseReply(text)
  if (reply) return 'Reply to ' + reply.id + ': ' + reply.text
  const m = /^<system-reminder>\nThe user (says|ran the command of) update (U\d+) \("([^\n]*)"\) (?:is resolved|from the card\. It ([^\n]*)\.\n)/.exec(text)
  return m ? (m[1] === 'says' ? 'Resolve ' + m[2] : 'You ran the command of ' + m[2] + ': it ' + m[4].replace('by the user', 'by you')) + ' · ' + m[3] : null
}
/** DSH's rule for such a text (uiConversation.userText): all of it, or nothing. */
export const queueRule = { id: 'rs-dsh-cockpit-queued', order: 5, match(text, from) { const line = from === 0 ? queueLine(text) : null; return line === null ? undefined : { id: this.id, start: 0, end: text.length, data: { text: line } } } }

/** The user answered or resolved it, and the agent has not settled it yet. */
export const withAgent = (t) => t.state === 'open' && Boolean(t.pending)
/** The agent works on it, or has it in its running turn: not in DSH's queue any more. */
export const atWork = (t) => withAgent(t) && !t.queued
/** On the user's list: open, and not with the agent. */
export const threadWaits = (t) => t.state === 'open' && !t.pending && !isRunning(t)
/** The user runs its command, and it has not ended. */
export const isRunning = (t) => Boolean(t.run) && t.run.state === 'running'
/** Something the agent needs from the user, not only news. */
export const isAsk = (t) => threadWaits(t) && !t.fyi
export const openThreads = (data, sessionId) => (data && data.threads ? data.threads.filter((t) => threadWaits(t) && (sessionId === undefined || t.sessionId === sessionId)) : [])
/** A host from before threads were handed over does not say which are with the agent: the ones the user wrote last in. */
export const readView = (data) => (!data || data.handover || !Array.isArray(data.threads) ? data
  : { ...data, threads: data.threads.map((t) => (t.state === 'open' && t.messages.length && t.messages[t.messages.length - 1].from === 'user' ? { ...t, pending: {} } : t)) })
/** The open asks of a board's steps: Map of step to thread. */
export const boardAsks = (data, board) => new Map((data && data.threads ? data.threads : []).filter((t) => t.state === 'open' && t.step !== undefined && t.board === board).map((t) => [t.step, t]))
/** Who such a step waits on instead. */
export const agentWait = (ask) => 'the agent (' + ask.id + ')'
/** The board with each step whose ask is with the agent waiting on the agent, not on the user. */
export function withAsks(board, asks) {
  if (!board || !Array.isArray(board.tasks)) return board
  return { ...board, tasks: board.tasks.map((t) => { const ask = asks.get(t.item); return ask && withAgent(ask) && t.waitingOn === 'user' ? { ...t, waitingOn: agentWait(ask) } : t }) }
}
/**
 * This session's threads first, then asks before news, then the last posted. Nothing here
 * changes when the user answers or the agent takes the answer, so a card stays where it is.
 */
export function orderThreads(threads, sessionId) {
  const rank = (t) => (t.sessionId === sessionId ? 0 : 2) + (t.fyi ? 1 : 0)
  const posted = (t) => Number(t.id.slice(1))
  return [...threads].sort((a, b) => rank(a) - rank(b) || posted(b) - posted(a))
}

/** The conversations of a board: the ones DSH lists, without subagents, last updated first. */
export const boardConversations = (ids, sessions) => (ids || []).filter((id) => sessions[id] && sessions[id].origin !== 'subagent').sort((a, b) => (sessions[b].updatedAt || 0) - (sessions[a].updatedAt || 0))

/** The lines of a command its card shows before "Show all". */
const RUN_LINES = 5
/** What the agent asked to get, as the host compares it. */
export const sendOf = (t) => ({ worked: Boolean(t.output && t.output.worked), failed: Boolean(t.output && t.output.failed) })
export const sentWords = (send) => (send.worked && send.failed ? 'Its output, whether it works or fails.' : send.failed ? 'If it fails, also its output. If it works, not.' : send.worked ? 'If it works, also its output. If it fails, not.' : 'Not its output.')
/** What it did get. */
export const gotWords = (run) => ((run.state === 'worked' ? run.send.worked : run.state !== 'lost' && run.send.failed) ? 'The agent also got the output' : 'The agent did not get the output')
export const runTitle = (run) => ({ running: 'Running', worked: 'Worked', failed: run.error ? 'Could not start' : 'Failed', stopped: 'Stopped', limit: 'Ended', lost: 'Result not known' })[run.state]
const lasted = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + (s % 60) + ' s' }
export function runDetail(run) {
  if (run.state === 'lost') return ' · DSH restarted while it ran. It may still be running.'
  const how = run.state === 'limit' ? ' at the limit of ' + Math.round(run.limit / 60000) + ' minutes' : run.state !== 'failed' ? '' : run.error ? ': ' + run.error : run.code === undefined ? ' by the signal ' + run.signal : ' with exit code ' + run.code
  return how + (run.ms === undefined || run.error ? '' : ' · ' + lasted(run.ms))
}

export function makeUpdates(React, { primitives, whenText, chevIcon, url, pollMs, CopyButton, warnIcon }) {
  const h = React.createElement
  /** DSH's own spinner; the words beside it say what it means. */
  const spinner = (size = 12) => { const Dot = primitives() && primitives().StateDot; return Dot ? h(Dot, { state: 'ongoing', size }) : null }
  // The update a link asked for, until its card is drawn.
  let wanted
  const want = (id) => { wanted = id ? { id, at: Date.now() } : undefined }
  // One poll per session shown, shared by the tab and the strip above the message box.
  const feeds = new Map()
  function feed(sessionId) {
    let f = feeds.get(sessionId)
    if (f) return f
    f = { state: {}, subs: new Set(), run: 0 }
    const publish = (state) => { f.state = state; for (const fn of f.subs) fn(state) }
    const load = async () => {
      const run = ++f.run
      clearTimeout(f.timer)
      if (!(typeof document !== 'undefined' && document.hidden)) {
        try {
          const res = await fetch(url + '?sessionId=' + encodeURIComponent(sessionId), { cache: 'no-store' })
          const body = await res.json()
          if (run !== f.run) return
          publish(res.ok ? { data: readView(body), error: body.error } : { data: f.state.data, error: body.error })
        } catch (error) {
          if (run !== f.run) return
          publish({ data: f.state.data, error: String(error.message || error) })
        }
      }
      if (f.subs.size && run === f.run) f.timer = setTimeout(load, pollMs)
    }
    f.act = async (body) => {
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId, ...body }) })
      const answer = await res.json().catch(() => ({}))
      // A refused answer brings the threads too: the one it was for says why.
      const data = res.ok && answer.threads ? answer : answer.view
      if (data) {
        // Drop an answer already on its way: it may be older than this change.
        f.run += 1
        clearTimeout(f.timer)
        publish({ data: readView(data) })
        f.timer = setTimeout(load, pollMs)
        // The other lists and the HQ count show it at once too, not at their next poll.
        for (const other of feeds.values()) if (other !== f && other.subs.size) other.load()
      }
      if (!res.ok) throw new Error(answer.error || 'HTTP ' + res.status)
      return answer
    }
    f.load = load
    feeds.set(sessionId, f)
    return f
  }
  function useUpdates(sessionId) {
    const f = feed(sessionId)
    const [, draw] = React.useState(0)
    React.useEffect(() => {
      const fn = () => draw((n) => n + 1)
      f.subs.add(fn)
      if (f.subs.size === 1) f.load()
      else fn()
      return () => { f.subs.delete(fn); if (!f.subs.size) { f.run += 1; clearTimeout(f.timer) } }
    }, [sessionId])
    return { ...f.state, act: f.act }
  }

  function Toggle({ label, checked, disabled, title, onChange, bare }) {
    const [error, setError] = React.useState('')
    const change = (on) => { setError(''); Promise.resolve(onChange(on)).catch((e) => setError(e.message)) }
    const Switch = primitives() && primitives().Switch
    return h('label', { className: 'dshc-switch', 'data-on': checked ? '' : undefined, title: error || title },
      bare ? null : label, error ? h('span', { className: 'dshc-err', role: 'alert' }, 'not saved') : null,
      Switch ? h(Switch, { checked, label, disabled, onChange: change })
        : h('input', { type: 'checkbox', role: 'switch', checked, disabled, 'aria-label': label, onChange: (e) => change(e.target.checked) }))
  }

  const hostIcon = (name, size) => { const Icon = (primitives() || {})[name]; return Icon ? h(Icon, { size }) : null }
  const runIcon = (state, size = 14) => (state === 'worked' ? h('span', { className: 'dshc-runok' }, hostIcon('IconCheckCircleOutlineRegular', size))
    : state === 'failed' || state === 'limit' ? h('span', { className: 'dshc-runbad' }, hostIcon('IconCloseCircleFillRegular', size)) : state === 'stopped' ? h('span', { className: 'dshc-runoff' }, hostIcon('IconStopFillRegular', size)) : warnIcon())
  /**
   * The command as it runs. A word never breaks at its hyphens. Several lines have numbers, drawn by the style so that they are
   * never copied, and what wraps is set in: so the rest of a long line cannot be taken for a command of its own.
   */
  const words = (command) => { const lines = command.split('\n'); return lines.map((line, n) => h('span', { key: n, className: 'dshc-line', 'data-numbered': lines.length > 1 ? '' : undefined },
    line.split(/(\s+)/).map((w, i) => (i % 2 ? w : h('span', { key: i, className: 'dshc-word' }, w))))) }

  /** What the user confirms: the command as it was when they pressed play, and what goes to the agent. */
  function RunDialog({ shown, close, run }) {
    const { Modal, Button } = primitives()
    return h(Modal, { open: true, onClose: close, title: 'Run this command?', closeLabel: 'Close',
      footer: h(React.Fragment, null, h(Button, { variant: 'outline', onClick: close }, 'Cancel'), h(Button, { variant: 'primary', onClick: run }, shown.lost ? 'Run again' : 'Run')) },
    h('div', { className: 'dshc-rd', 'data-dsh-cockpit-card': '', 'data-run-dialog': '' },
      shown.lost ? h('p', { className: 'dshc-rdwarn', role: 'alert' }, warnIcon(), h('span', null, 'The last run has no known result. It may have finished, or still be running.')) : null,
      h('pre', { tabIndex: 0 }, h('code', null, words(shown.command))),
      shown.command.includes('\n') ? h('p', { className: 'dshc-rdn' }, 'It stops at the first line that fails.') : null,
      h('p', { className: 'dshc-rdw' }, hostIcon('IconFolderOpenOutlineRegular', 14), h('span', null, 'In ', h('b', null, shown.cwd), ', with your own permissions')),
      h('h4', null, 'What it does, in the agent\'s words'), h('p', { dir: 'auto' }, shown.does),
      h('h4', null, 'What the agent gets'),
      h('ul', null, h('li', null, 'The command and whether it worked (its exit code).'), h('li', null, sentWords(shown.send))),
      h('p', { className: 'dshc-rdn' }, 'You see the output here either way.')))
  }

  /** The command of an update with Copy, play where it may run, and the last run with its output. */
  function RunBox({ t, act, busy }) {
    const [shown, setShown] = React.useState(undefined)
    const [all, setAll] = React.useState(false)
    const [full, setFull] = React.useState(undefined)
    const [error, setError] = React.useState('')
    const run = t.run
    React.useEffect(() => { setFull(undefined) }, [run && run.id, run && run.state])
    // The command that ran, when the agent has asked for another one since.
    const other = run && run.command !== t.command
    const unsent = Boolean(run) && t.messages.some((m) => m.ran === run.id && m.unsent)
    const offer = t.offer || {}
    const host = primitives() || {}
    const play = offer.cwd && threadWaits(t) && host.Modal && host.Button
    const start = async () => {
      const a = shown
      setShown(undefined)
      setError('')
      try { await act({ action: 'run', id: t.id, command: a.command, cwd: a.cwd, send: a.send, last: a.last }) } catch (e) { setError(e.message) }
    }
    const earlier = async () => {
      try { const res = await fetch(url + '?output=' + encodeURIComponent(t.id), { cache: 'no-store' }); const body = await res.json(); if (!res.ok) throw new Error(body.error); if (body.output) setFull(body.output) } catch (e) { setError(e.message) }
    }
    // All of a running command's output goes on growing.
    React.useEffect(() => { if (full !== undefined && isRunning(t)) earlier() }, [run && run.ms])
    const box = (command, buttons) => {
      const lines = command.split('\n')
      const cut = !all && lines.length > RUN_LINES + 1
      return h('div', { className: 'dshc-cmd', 'data-command-box': '' },
        h('div', { className: 'dshc-runc' }, h('code', null, words(cut ? lines.slice(0, RUN_LINES).join('\n') : command)), cut ? h('button', { type: 'button', className: 'dshc-uplink', onClick: () => setAll(true) }, 'Show all ' + lines.length + ' lines') : null),
        h('span', { className: 'dshc-runb' }, buttons, h(CopyButton, { text: command, label: 'Copy command for ' + t.id, words: '' })))
    }
    const text = full === undefined ? run && run.tail : full
    const result = run ? h('div', { className: 'dshc-runo', 'data-run': run.state },
      h('div', { className: 'dshc-runh', role: 'status' }, isRunning(t) ? spinner() : runIcon(run.state), h('span', null, h('b', null, runTitle(run)), runDetail(run)),
        isRunning(t) ? h('button', { type: 'button', className: 'dshc-btn', onClick: () => act({ action: 'stop', id: t.id, run: run.id }).catch((e) => setError(e.message)) }, hostIcon('IconStopFillRegular', 12), 'Stop')
          : h('span', { className: 'dshc-runs' }, t.unreachable || unsent ? 'The agent did not get it' : t.queued ? '' : gotWords(run))),
      run.cut && full !== undefined ? h('p', { className: 'dshc-runm' }, 'Only the end was kept.') : null,
      full === undefined && run.more ? h('button', { type: 'button', className: 'dshc-uplink dshc-runm', onClick: earlier }, run.cut ? 'Show more of the output' : 'Show ' + run.more + ' earlier line' + (run.more === 1 ? '' : 's')) : null,
      text ? h('pre', { tabIndex: 0 }, text) : null) : null
    return h(React.Fragment, null,
      other ? h('div', { className: 'dshc-cmdbox' }, box(run.command), result) : null,
      t.command && (t.state === 'open' || !other) ? h('div', { className: 'dshc-cmdbox' },
        box(t.command, play ? h('button', { type: 'button', className: 'dshc-btn dshc-play', disabled: busy, title: 'See what it does, then run it', 'aria-label': 'Run the command of ' + t.id,
          onClick: () => setShown({ command: t.command, cwd: offer.cwd, does: t.does, send: sendOf(t), last: run ? run.id : null, lost: Boolean(run) && run.state === 'lost' }) }, hostIcon('IconPlayOutlineRegular', 14) || 'Run') : null),
        offer.terminal ? h('p', { className: 'dshc-runn' }, hostIcon('IconTerminalOutlineRegular', 14), h('span', null, 'Needs a terminal: ' + offer.terminal + ' Copy it, run it there, then press Resolve.')) : offer.copy ? h('p', { className: 'dshc-runn' }, h('span', null, offer.copy)) : null,
        other ? null : result) : null,
      error ? h('p', { className: 'dshc-uperr', role: 'alert' }, error) : null,
      shown ? h(RunDialog, { shown, close: () => setShown(undefined), run: start }) : null)
  }

  /** How many updates are on the user's list: orange when one of them asks for something, grey when all are news. waiting: sessions that wait for an approval, in HQ. */
  function UpdateCount({ threads, waiting = 0, ...props }) {
    const n = threads.filter(threadWaits).length + waiting
    if (!n) return null
    const asks = threads.filter(isAsk).length + waiting
    const words = n + ' open, ' + (asks ? asks + (asks === 1 ? ' needs you' : ' need you') : 'only news')
    return h('span', { ...props, className: asks ? 'dshc-n' : 'dshc-n dshc-nq', 'data-open-updates': n, role: 'img', title: words, 'aria-label': ' ' + words }, n)
  }

  /** Tasks | Updates | Inbox, and this session's Unattended switch. items: the open Inbox items, which wait for nobody, so quiet. */
  function TopBar({ tab, setTab, data, sessionId, act, items }) {
    const all = Boolean(data && data.unattendedAll)
    const pick = (value, label) => h('button', { type: 'button', 'aria-pressed': tab === value, 'data-board-tab': value, onClick: () => setTab(value) }, label)
    return h('div', { className: 'dshc-top' },
      h('span', { className: 'dshc-vsw', role: 'group', 'aria-label': 'Board tabs' }, pick('tasks', 'Tasks'),
        pick('updates', ['Updates', h(UpdateCount, { key: 'n', threads: openThreads(data, sessionId) })]),
        pick('inbox', ['Inbox', items ? h('span', { key: 'n', className: 'dshc-n dshc-nq', 'data-open-items': items }, items) : null])),
      h(Toggle, { label: 'Unattended', checked: all || Boolean(data && data.unattended), disabled: !data || all,
        title: all ? 'On for all sessions: turn that off in HQ' : 'For when you are not following this chat: the agent\'s news and questions go to Updates. What you ask in the chat is answered in the chat.',
        onChange: (on) => act({ action: 'unattended', on }) }))
  }

  function Thread({ t, now, act, sessionTitle, openSession }) {
    const [draft, setDraft] = React.useState('')
    const [busy, setBusy] = React.useState(false)
    const [error, setError] = React.useState('')
    const [older, setOlder] = React.useState(false)
    const run = async (body, done) => {
      setBusy(true)
      setError('')
      try { await act({ id: t.id, ...body }); if (done) done() } catch (e) { setError(e.message) }
      setBusy(false)
    }
    const send = () => { if (draft.trim() && !busy) run({ action: 'reply', text: draft }, () => setDraft('')) }
    const open = t.state === 'open'
    const mine = threadWaits(t)
    const ref = React.useRef(null)
    const light = React.useRef(null)
    React.useEffect(() => holdLight(light.current), [atWork(t)])
    // A link to this update opened the list: show it.
    React.useEffect(() => {
      if (!wanted || wanted.id !== t.id || Date.now() - wanted.at > 5000 || !ref.current) return
      wanted = undefined
      // One taller than the view opens at its title.
      const view = ref.current.closest('[data-dsh-cockpit-board]')
      ref.current.scrollIntoView({ block: view && ref.current.offsetHeight > view.clientHeight - 120 ? 'start' : 'center' })
      ref.current.focus({ preventScroll: true })
    })
    const button = (action, label, title) => h('button', { type: 'button', className: 'dshc-btn', disabled: busy, title, onClick: () => run({ action }) }, label)
    // The last run stands in the box of its command.
    const messages = t.messages.filter((m) => !m.ran || !t.run || m.ran !== t.run.id)
    const cut = !older && messages.length > 4 ? messages.length - 3 : 0
    return h('article', { className: 'dshc-up', 'data-update': t.id, 'data-state': t.state, 'data-waiting': isAsk(t) ? '' : undefined, 'data-with-agent': atWork(t) ? '' : undefined, 'data-queued': withAgent(t) && t.queued ? '' : undefined, ref, tabIndex: -1, 'aria-label': t.id + ' ' + t.title },
      h('header', { className: 'dshc-uphd' },
        h('span', { className: 'dshc-upt' }, h('span', { className: 'dshc-mono dshc-upid' }, t.id), t.title),
        !open ? button('reopen', 'Reopen')
          : isRunning(t) && !t.pending ? null
          : withAgent(t) && t.queued ? h('span', { className: 'dshc-queued' },
            h('span', { className: 'dshc-queued-w', role: 'status', title: t.queued === 'working' ? 'The agent is working. It takes this as its next turn.' : undefined }, hostIcon('IconQueueOutlineRegular', 14) || hostIcon('IconQueueOutlineMedium', 14), 'Queued'),
            h('button', { type: 'button', className: 'dshc-uplink', disabled: busy, title: t.queued === 'working' ? 'Put it into what the agent is doing now' : 'Start the agent on it', onClick: () => run({ action: 'sendNow' }) }, 'Send now'))
          : !mine ? h('span', { className: 'dshc-with', role: 'status' }, h('span', { className: 'dshc-mk', 'data-mark': 'now', 'aria-hidden': true }), 'With the agent')
          : h('span', { className: 'dshc-upacts' }, t.unreachable ? button('close', 'Close anyway', 'Close it for good: no agent will check it') : null,
            t.fyi ? button('resolve', 'Got it') : button('resolve', 'Resolve', 'Tell the agent this is settled: it checks, then closes it')),
        h('span', { className: 'dshc-upmeta' },
          sessionTitle && !openSession ? h('span', null, sessionTitle) : null,
          sessionTitle && openSession ? h('button', { type: 'button', className: 'dshc-uplink', title: 'Open this session', onClick: openSession }, sessionTitle) : null,
          h('span', null, whenText(t.updatedAt, now)),
          t.step !== undefined ? h('span', null, 'step ' + t.step) : null,
          open ? null : h('span', null, 'Resolved by ' + (t.resolvedBy === 'user' ? 'you' : 'the agent') + (t.reason ? ': ' + t.reason : '')))),
      h('div', { className: 'dshc-upms' },
        cut ? h('button', { type: 'button', className: 'dshc-uplink dshc-upold', onClick: () => setOlder(true) }, 'Show ' + cut + ' earlier') : null,
        messages.slice(cut).map((m, i) => h('div', { key: cut + i, className: 'dshc-upm', 'data-from': m.from, 'data-claim': m.claim ? '' : undefined, title: whenText(m.at, now) }, m.from === 'agent' && primitives() && primitives().MarkdownText
          ? h(primitives().MarkdownText, { text: m.text, labels: MARKDOWN_LABELS }) : h('span', { className: 'dshc-uptext' }, m.claim && !m.ran ? 'You marked this as resolved' : m.text), m.unsent ? h('small', { className: 'dshc-unsent' }, 'Not sent') : null))),
      (open && t.command) || t.run ? h(RunBox, { t, act, busy }) : null,
      withAgent(t) && t.queued === 'stopped' ? h('p', { className: 'dshc-upnote dshc-upquiet' }, 'The agent is not working now. It takes this after your next message in its conversation, or when you press Send now.') : null,
      mine && t.unreachable ? h('p', { className: 'dshc-upnote', role: 'alert' }, t.unreachable)
        : mine && t.returned ? h('p', { className: 'dshc-upnote', role: 'status' }, 'The agent stopped without answering this. You can send it again.')
        : mine && t.unsent ? h('p', { className: 'dshc-upnote', role: 'status' }, 'The agent did not get this: it was taken out of the queue. That also happens when DSH restarts.') : null,
      mine && t.replies ? h('div', { className: 'dshc-upq' }, t.replies.map((r) => h('button', { key: r, type: 'button', className: 'dshc-btn', disabled: busy, 'data-suggested': r === t.suggested ? '' : undefined, onClick: () => run({ action: 'reply', text: r }) },
        r, r === t.suggested ? h('small', null, 'suggested') : null))) : null,
      h('div', { className: 'dshc-upf' },
        h('textarea', { rows: 1, value: draft, placeholder: 'Reply…', 'aria-label': 'Reply to ' + t.id, onChange: (e) => setDraft(e.target.value),
          onKeyDown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !(e.nativeEvent && e.nativeEvent.isComposing)) { e.preventDefault(); send() } } }),
        h('button', { type: 'button', className: 'dshc-btn', disabled: busy || !draft.trim(), onClick: send }, 'Send')),
      error && !(mine && t.unreachable) ? h('p', { className: 'dshc-uperr', role: 'alert' }, error) : null,
      atWork(t) ? h('span', { className: 'dshc-glass', 'aria-hidden': true, style: { '--n': Number(t.id.slice(1)) } }, h('i'), h('i'), h('i')) : null,
      atWork(t) ? h('span', { className: 'dshc-light', 'aria-hidden': true, ref: light, style: { '--n': Number(t.id.slice(1)) } }, h('i'), h('i'), h('i'), h('i')) : null)
  }

  /** The threads of one session, the open ones first. */
  function UpdatesView({ data, error, act, sessionId, now, openPage }) {
    const [showDone, setShowDone] = React.useState(false)
    if (!data) return h('p', { className: 'dshc-msg', role: error ? 'alert' : undefined }, error ? 'Updates unavailable: ' + error : 'Loading updates…')
    const mine = data.threads.filter((t) => t.sessionId === sessionId)
    const open = orderThreads(mine.filter((t) => t.state === 'open'), sessionId)
    const done = mine.filter((t) => t.state !== 'open')
    const cards = (list) => list.map((t) => h(Thread, { key: t.id, t, now, act }))
    return h('div', { 'data-updates': '' },
      openPage ? h('div', { className: 'dshc-uptools' }, h('button', { type: 'button', className: 'dshc-uplink', 'data-all-updates': '', onClick: openPage }, 'All sessions in HQ ›')) : null,
      error ? h('p', { className: 'dshc-msg dshc-err', role: 'alert' }, error) : null,
      h('div', { className: 'dshc-ups' },
        open.length ? cards(open) : h('p', { className: 'dshc-agnote' }, 'Nothing needs you.'),
        done.length ? h('button', { type: 'button', className: 'dshc-done-h', 'aria-expanded': showDone, onClick: () => setShowDone(!showDone) }, chevIcon(showDone), 'Resolved ' + done.length) : null,
        showDone ? cards(done) : null))
  }

  /** Your reply to an update, in the chat: which update, then only what you wrote. */
  function ReplyCard({ data, openUpdates }) {
    const Bubble = (primitives() && primitives().UserMessageBubble) || 'div'
    const at = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hour12: false }).format(data.time)
    return h('div', { className: 'dshc-reply', 'data-update-reply': data.id, role: 'group', 'aria-label': 'Your reply to ' + data.id },
      h('div', { className: 'dshc-reply-w' }, h(Bubble, { className: 'dshc-reply-b' },
        h('button', { type: 'button', className: 'dshc-reply-h', title: 'Open Updates', onClick: openUpdates }, 'Reply to ' + data.id + ' · ' + data.title),
        h('div', { className: 'dshc-reply-t' }, data.text))),
      h('span', { className: 'dshc-reply-at' }, at))
  }

  /** "✓ You marked U5 as resolved · title", in the chat where the agent got it. */
  function SignalLine({ data, openUpdates }) {
    if (data.action === 'ran') {
      const how = { worked: 'it worked', failed: data.code === undefined ? 'it failed' : 'it failed with exit code ' + data.code, stopped: 'you stopped it', limit: 'it was ended at the time limit', lost: 'its result is not known' }[data.run]
      return h('div', { className: 'dshc-sig', 'data-update-signal': data.id, 'data-action': data.action },
        h('button', { type: 'button', title: 'Open Updates', onClick: openUpdates }, runIcon(data.run), h('span', null, 'You ran the command of ' + data.id + ': ' + how + ' · ' + data.title)))
    }
    const Icon = primitives() && primitives()[data.action === 'reopened' ? 'IconRefreshOutlineRegular' : 'IconCheckCircleOutlineRegular']
    return h('div', { className: 'dshc-sig', 'data-update-signal': data.id, 'data-action': data.action },
      h('button', { type: 'button', title: 'Open Updates', onClick: openUpdates }, Icon ? h(Icon, { size: 14 }) : null, h('span', null, 'You ' + (data.action === 'claimed' ? 'marked ' + data.id + ' as resolved' : data.action + ' ' + data.id) + ' · ' + data.title)))
  }

  /** One line above the message box while the session is unattended, needs the user or has news for them. */
  function UpdatesStrip({ data, sessionId, open }) {
    if (!data) return null
    const list = openThreads(data, sessionId)
    const asks = orderThreads(list.filter((t) => !t.fyi), sessionId)
    const n = list.length
    const on = data.unattended || data.unattendedAll
    if (!on && !n) return null
    // Short beside what needs the user, which a narrow strip would otherwise cut off.
    const mode = !on ? '' : n ? 'Unattended' : 'Unattended: the agent\'s news and questions go to Updates'
    const need = asks.length > 1 ? asks.length + ' updates need you' : asks.length ? 'Needs you:' : ''
    const rest = asks.length === 1 ? ' ' + asks[0].title : asks.length ? '' : n ? n + ' open update' + (n === 1 ? '' : 's') : ''
    const words = [mode, need + rest].filter(Boolean).join(' · ')
    const go = () => open(asks.length ? asks[0].id : undefined)
    return h('div', { 'data-dsh-cockpit-dock': '', 'data-updates-strip': '' },
      h('div', { className: 'dshc-strip', role: 'button', tabIndex: 0, title: words, 'aria-label': words + ' · Updates', 'data-kind': need ? 'needs you' : undefined, onClick: go, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go() } } },
        need ? h('span', { className: 'dshc-ic' }, warnIcon()) : null,
        h('span', { className: 'dshc-focus dshc-trunc' }, mode, mode && need + rest ? ' · ' : '', need ? h('span', { className: 'dshc-need' }, need) : null, rest), h('span', { className: 'dshc-go' }, 'Updates ›')))
  }
  return { useUpdates, want, spinner, Toggle, Thread, UpdateCount, TopBar, UpdatesView, UpdatesStrip, ReplyCard, SignalLine }
}
