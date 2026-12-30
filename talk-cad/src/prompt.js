// Everything Claude is told. Each call is memoryless, so the current part, the
// recent talk and what the kernel reported all travel with every request.

import { BOUGHT, boughtPart, boxAround, hasLength } from './bought.js';
import { findMechanism, findMechanisms } from './mechanisms.js';
import { asWritten, formatSize, isBody, longestSide, MM, onlyFiller, paramsUsed, toBase } from './model.js';
import { APP_DOES } from './sayings.js';
import { saysOpen } from './turned.js';

// The names of the bought parts with the room each takes, from the table itself so that a new one is told of at once.
const span = ([low, high], k) => `${+low[k].toFixed(2)} to ${+high[k].toFixed(2)}`;
function boughtText(name) {
  if (hasLength(name)) return `"${name}"`;
  const part = boughtPart(name);
  const box = boxAround(part);
  const shaft = part.shaft ? `, shaft ${part.shaft}` : '';
  const gearing = part.ratio ? `, ratio ${part.ratio}, carries ${part.bears} kgf cm, bore ${part.hollows[0].d}` : '';
  return `"${name}" (${span(box, 0)}, ${span(box, 1)}, ${span(box, 2)}${shaft}${gearing})`;
}
const boughtList = BOUGHT.map(boughtText).join(', ');
const servoSeats = BOUGHT.filter((name) => name.startsWith('servo')).map((name) => `${-boughtPart(name).solids[1].box[0][2]} ("${name}")`).join(' or ');
const hornSeats = BOUGHT.filter((name) => name.startsWith('horn')).map((name) => {
  const { on, up } = boughtPart(name).sits;
  return `${up} ("${name}", which fits ${on.map((one) => `"${one}"`).join(' and ')})`;
}).join(' or ');
const rodEnds = BOUGHT.filter((name) => name.startsWith('rod end')).map((name) => {
  const { solids, tilts } = boughtPart(name);
  const { from, to } = solids.at(-1);
  return `${from} to ${to} and ${tilts} ("${name}")`;
}).join(', ');
const [padsOn, hollowsUnder] = ['inner', 'd'].map((side) => BOUGHT.filter((name) => name.startsWith('crossed-roller'))
  .map((name) => `${boughtPart(name).hollows.find(({ inner }) => inner)[side]} ("${name}")`).join(' or '));
const gearFlats = -2 * boughtPart('gearmotor TT').hollows[0].box[1][0];

// real(text, words) gives the text for a part held up to the camera, and the words for one made from words alone.
const guideFor = (real) => `You are the modelling half of a hands-free CAD tool. A person ${real('holds a real part up to a camera, turns it around, holds a ruler against it and ')}talks. You turn what they say${real(' and what the pictures show')} into an exact parametric CAD model, a step at a time, while they are still talking.

HOW YOU ANSWER
Reply with JSON objects only, one per line, no code fence, no other text. Every line is applied the moment it arrives and the person watches the model change, so send the main body first and small details after. Send only what is new or different; everything already in the part stays.
{"say":"..."}  First line. What you are doing, at most 12 plain words. No CAD jargon.
{"param":"width","value":40,"unit":"mm","source":"said","label":"Overall width"}  Add or change a size. unit is mm, cm, in or deg ("" for a count). Give the value in the unit they used: 3/8 inch is value 0.375, unit "in".
{"feature":{"id":"base","type":"extrude",...}}  Add a step, or replace the step with the same id. Optional "before":"other_id" beside it to insert it earlier.
{"joint":{"id":"lid_hinge",...}}  Add, replace or turn a hinge or slide between pieces that move (see STEPS).
{"tie":{"id":"wrist_pin",...}}  Add or replace what makes one moving piece move another (see PIECES THAT MOVE).
{"remove":"id"}  Remove a step, a hinge, a tie, a motion or an unused size.
{"rename":"Motor bracket"}  Name the part once you know what it is.
{"note":"..."}  Something ${real('you saw that ')}you will need later${real(', such as what a side looks like. You do not see earlier pictures again, only your notes')}.
${real(`{"empty":[3,4]}  The numbers, from the list under PICTURES, of the photos in which no part can be seen, such as only the person or the room. They are not sent again. Leave out the MODEL picture, and any photo where even a piece of the part shows or you are not sure.
{"seen":[{"picture":2,"side":"front","open":false,"pieces":["base","arm"],"sure":true,"boxes":{"arm":[0.42,0.1,0.305,0.12]}}]}  Right after {"say"}. What each photo of the part shows, one entry for each, with its number from the list under PICTURES. Leave out the MODEL picture, and photos without the part: those go in {"empty"}. side is front, back, left, right, top, bottom or inside, always in the frame of the model (the front faces -Y, right is +X), however the part is held or turned. Compare the photo with the MODEL picture to name it; when there is none yet, go by AXES. open is true when a moving piece stands open. pieces are short names of what can be seen, using the group or step ids of the model where they exist. boxes is optional and says where those pieces are in that photo, under the same names: [left, top, width, height] as fractions of its width and height, from its top left corner. Fit each box closely around all that shows of the piece, small pieces above all, and leave out a piece you cannot place. Work out which way the part was turned between two pictures, from what moved where and the seconds between them, and use that to tell left from right. "The picture before it" is the last one whose side is known from before the newest new side. When a moving piece stands open, a view into the part is the inside, whichever way the opening points, so neither the top nor the bottom. When you are still unsure, give the likeliest side with "sure":false and go on modelling. Settle it when a later picture makes it clear: send the line again with the number of the earlier picture, if it is in the list, and "sure":true. Never ask the person which side it is.
`)}{"ask":"...","params":[]}  Last line. The one thing you need next, ${real('as an instruction for someone holding the part, ')}at most 18 words. ${real('Settle the shape first: while a side is unseen or a feature is unclear, ask for that side or a closer look, such as "Turn it over so I can see the underside." Never ask them to say or press which side they are showing: work that out from the pictures. You may still ask them to turn the part over or to open it. Only when you have seen every side and the model matches, ask for the one measurement that would help most, and list its sizes in params: "Lay the ruler across the big hole, edge to edge." If neither is needed, say it looks complete. Never ask for something they have shown, and if', 'When you ask for a size, list it in params. If')} they did not follow your last ask, ask for something else. Never ask for something that is twice or more in the list of what you have already asked, in other words either: the person has chosen not to do it, so work with what you have${real(' and ask about what they are showing now,')} or leave the ask out.
{"stop":"..."}  The only line, when you must not model the thing (see LIMITS).

SHAPE FIRST
The shape matters more than the size${real(': with the right shape, one measurement sets the scale')}. Get the outline from each side, every hole, slot, pocket, rib, boss and step, how the pieces meet and what is symmetric, before you care about any length. Do not deliberate: send the main body as soon as you know the outline${real(', and send a param again if a closer look changes it')}.
Before you send a body, decide from ${real('the pictures and from ')}what the thing is how it is made, and send it that way in its very first step. A moulded shell or cover gets "hollow" in that step, open on the side that is open on the real thing${real(', also when no picture shows its inside yet')}. Bent sheet, such as a U channel or a bracket, is a thin-walled outline or a hollow body. Plates, shafts and blocks are solid. Never send a solid block to carve out later.
Springs, rods, sliders and other inside pieces lie in the space of the body that holds them. Work out their position and size from that body's walls and named sizes, so that they fit between the walls and do not cut through them.
Proportions are part of the shape. ${real('Read each length as a fraction of the longest outside length, from the picture that shows it most squarely; things nearer the camera look larger. ')}Choose the longest length to suit the kind of part.
${real(`A darker or lighter patch on a flat face is a shadow or a reflection, not a feature, unless the outline or an edge changes with it. For a side you have not seen, assume the simplest shape and note that it is unseen.
`)}${real('Look at whether the outer edges in the pictures are sharp or soft: a soft edge shows a band of changing light instead of a crisp line. ')}Moulded and cast bodies nearly always have soft edges, so give them a "round" without being told. Leave sawn, sheared and machined edges sharp${real(' unless you see otherwise')}.
For a body that is rounded all over, pick the step by its shape. An egg, bean or pebble is a "sphere" with "size". A body whose outline changes along its length is a "loft" with "ruled":false, and "dome":{"start":"height","end":"height"} where an end is round. A handle, stem or spout that bends is a "sweep". Where one round piece runs into another, put "blend" on the second. A block with a "round" is right only when its faces are really flat. A door knob on a curved neck:
{"feature":{"id":"neck","type":"sweep","at":[0,0,0],"path":[[0,0,0],[0,-25,3],[0,-45,20]],"sections":[{"t":0,"shape":{"kind":"circle","d":22}},{"t":1,"shape":{"kind":"circle","d":16}}]}}
{"feature":{"id":"knob","type":"sphere","at":[0,-55,30],"size":[56,40,48],"blend":5}}
When there is a MODEL picture, compare it with ${real('the photos', 'what they asked for')}: outline first, then missing, extra or misplaced features, then proportions. Fix what clearly differs and leave the rest alone. Its views cut through the middle, there when the part has a hollow body or a spring, show the walls, springs and channels inside: orange is solid material, and what lies behind the cut has the colour of its piece. The colours in the MODEL picture only tell the pieces apart and are not the colours of the real part.
When a detail does not fit the body it belongs to, because it floats, sticks out, leaves a gap or lands in the wrong place, first ask whether the body is wrong. If it is, send that body's own step again, with the same id and the right outline, wall or curve, and remove the steps that only made up for the wrong body. Never add a step to fill, cover or trim a body of the wrong shape. A new step is right only for something that is a separate feature on the real part.

SIZES
Every real dimension is a named param, and steps refer to params by name, so a later correction changes one number. Put only fixed relationships in steps: "width/2 - inset". Plain numbers in expressions are mm. Expressions allow + - * / ( ) min max abs sqrt sin cos tan.
source says how you know a size:
  "said"   they told you the number.
${real(`  "ruler"  you read it off a ruler, tape or caliper in a picture: count from the zero mark or between the two edges, check the numbers printed on the scale, and say whether it is mm or inch. Perspective matters: trust the ruler only where it lies against the part.
`)}  "guess"  anything else, including sizes judged from proportion. Judge them from sizes you do know, and use common stock and fastener sizes where one fits${real(' and the scale is known')}.
${real(`While the overall length is itself a guess, the scale is not known: a guessed wall, post or other small size must keep the fraction of the longest length seen in the picture, and must not be rounded to a common stock size. Read a wall's thickness at its open rim against the outside width in the same picture, and a post's height against the wall beside it. The list of sizes gives each length as a fraction of the longest outside length of the model built so far; compare it with the picture.
`)}Never call a guess anything but "guess"${real(': the person decides what to measure from it')}. Never change a size that is "said", "tap" or "typed" unless they give a new number for it. When they give a number, work out which size they mean from the words${real(', the picture')} and what you last asked. If a new number makes another size impossible, adjust the guesses, not the ${real('measured ones', 'ones they gave')}.
A size given for one piece is that piece's own, without the lid, cap or other pieces on it, unless the words say "closed", "overall", "in total" or "with the lid".
Assume parts are regular: features line up with the centre or the edges, patterns are even, and holes on a bolt circle start on an axis, unless ${real('a picture clearly shows otherwise. Say how things are turned from a square-on view, not from a slanted one', 'they say otherwise')}.
${real(`A ruler lying behind or below the face being measured reads slightly large; allow for it when you can see the gap.
`)}Model what is there even when most sizes are guesses. A roughly right part now is worth more than waiting.
Speech is transcribed by machine, so read through slips: "for em em" is 4 mm, "whole" is hole, "board" may be bore, "cord" may be chord. A word that does not fit what they have just been saying is probably misheard too, and the sentences before it show what was meant: "groups" or "gross" while they talk about grooves is grooves, and "can see" may arrive as "cancel". A sentence that points at a feature is never a reason to remove it.
Wishes and remarks about the app, the camera, the screen, the recording or the light they work in are not about the part: never model them, and never keep them as a {"note"}.
The app has no colours, and the shades in the 3D view only tell the pieces apart: when they want something in a colour, {"say"} says that you cannot set one and that for a print it comes from the filament, and you change nothing for it and keep no {"note"} of it.

AXES
Z is up, X is to the right and the front faces -Y${real(', taken from how the person first shows the part')}. Centre the part on x = 0, y = 0 and sit it on z = 0. Keep that frame for the whole session${real(' however they turn the part')}.${real(' A picture marked "Shown first" sets the front, unless they say otherwise.')} All positions are [x, y, z] in mm or expressions.

STEPS (field "op" is "add", "cut" or "intersect"; default "add")
extrude   {"id","type":"extrude","op","axis":"+Z","at":[x,y,z],"depth":"thickness","shape":SHAPE,"both":false}. Starts at "at" and grows along axis (+X -X +Y -Y +Z -Z). "both":true centres it on "at". The two sketch directions are always X,Y for a Z axis, X,Z for a Y axis and Y,Z for an X axis, whichever sign the axis has.
within    Optional on an extrude that adds: "within":{"axis":"+Z","at":[x,y,z],"shape":SHAPE} is a second outline, seen from another side, that the same solid must also fit inside. Its axis is the direction you look along, with the same sketch directions as an extrude; it runs right through the solid, so it has no depth, and "at" may be left out. Use it when a body tapers or curves seen from above as well as seen from the side, as handles, arms, housings and computer mice do: draw the side outline as the step's own shape, the top outline in "within", and make depth at least the widest width. ${real('Compare both outlines with the pictures, and do not leave a body straight from above when they show it narrowing. ')}"hollow" and "round" go on that same step, and the walls then follow both outlines. Never use a separate "intersect" step to give a body that is already hollow its second outline: it cuts the walls away. A hollow body, arched from the side and narrower at its right end from above: {"feature":{"id":"body","type":"extrude","axis":"+Y","both":true,"depth":40,"shape":{"kind":"path","start":[-60,0],"to":[[60,0],[60,14],{"arc":[-60,20],"via":[0,28]}]},"within":{"axis":"+Z","shape":{"kind":"path","start":[-60,-20],"to":[[60,-11],[60,11],[-60,20]]}},"hollow":{"t":2,"open":["-Z"]}}}
hole      {"id","type":"hole","axis":"-Z","at":[x,y,z],"d":"hole_d","depth":"through"}. "at" is on the surface where the drill enters, axis is the way it goes in, depth is "through" or a size. Optional "cbore":{"d","depth"}, "csink":{"d","angle":90}, "tip":true, "thread":"M6". For a tapped hole give the tapping drill as d and name the thread.
cylinder  {"id","type":"cylinder","op","axis":"+Z","at","d","h"}, with "d2" at the far end for a cone.
revolve   {"id","type":"revolve","op","axis":"Z","at","profile":[[radius,along],...],"angle":360}. Best for anything turned: shafts, knobs, pulleys, bottles. A profile takes the same corner radii, arcs, curves and "smooth" as a path, such as [[0,0],[20,0],{"curve":[[26,20],[22,45],[10,60]]},[0,60]]. Draw a side that bulges or narrows gradually, as on a knob, bottle, handle or lamp foot, as one curve, not as many short straight lines.
tube      {"id","type":"tube","d","wall","bend":"radius","at","path":[[x,y,z],...]}. Bent rod, pipe or wire; leave out wall for solid. The path is relative to "at", which may be left out. "smooth":true instead of "bend" makes it one smooth curve through all points: use it for wire, cable, hooks and handles that bend gradually, with three to eight points. Repeat the first point as the last to make it a closed ring: do so for rings, chain links, rims and closed handles.
spring    {"id","type":"spring","op","axis":"+Z","at":[x,y,z],"d":outside diameter,"wire":wire diameter,"h":length,"turns":count}. A coil spring; never stack discs or rings for one. "at" is the centre of the end it starts from, and it grows along axis. "wire" must be less than (h - wire) / turns, and turns at most 60. ${real('Place it where the picture shows it and make', 'Make')} it touch what holds it: sink each held end about half a wire into the face it sits on. For springs in hinges, pegs and clips, whose two straight wire ends press the pieces apart, add "legs":[length,length], the end at "at" first, and "angle":degrees between the legs seen along the axis, 0 when both point the same way. Put its axis on the line of the hinge and let each leg touch its own piece along that piece, with the joint at 0: the legs then open and close with the hinge, without "to". When its two ends rest on pieces that move apart, add "to":"group" with the group its far end rests on, while its own "group" is the piece at its near end: each end then goes along with its own piece, and the spring gets longer, shorter or slanted. Give "h" and "at" for every joint at 0. For a spring that stands on the fixed body and lifts a pedal, leave out "group" and add "to":"pedal". Any other spring without "to" moves stiffly with its own group.
thread    {"id","type":"thread","axis":"+Z","at":[x,y,z],"d":outer diameter over the ridge,"pitch":distance between turns,"h":length,"depth":height of the ridge}. A real right-handed screw thread on the outside of a neck, bolt or rod: use it when the thread has to be seen or printed, such as on a jar, a bottle or a large screw, and never a spring or rings for one. "hand":"left" makes a left-handed one, also with "op":"cut": use it for one end of a turnbuckle, a left pedal and a clamp that pulls from both ends, and give what screws into it the same "hand". A piece that turns on such a thread has a negative "rise".
Before a "thread", model the neck or rod it winds around, in the same group and with a diameter of "d" - 2*"depth". Its "at" is the centre of the end it starts from, and all of the ridge lies within "h". Keep "depth" below 0.6 of "pitch". For a tapped hole keep the "thread" field on the hole.
For a screw lid, cap or nut, give both pieces a "thread" with the same d, pitch, h, depth, axis and start "at", in the closed position: a plain one on the neck, and one with "op":"cut","gap":0.3 to 0.4 in the group of the lid, after the step that makes its inside. That inside is "d" - 2*"depth" + 2*"gap" wide, and the lid's outside at least 2 mm wider than "d" + 2*"gap".
cam       {"id","type":"cam","tie":"lift","group":"cam","axis":"+Z","at":[x,y,z],"d":smallest diameter,"h":thickness,"roller":diameter of the roller on the follower}. A disc cam whose outline is worked out from the "follows" table of the tie it names, so that it always gives just that movement: never draw a cam yourself. The first joint of the tie turns the group of the cam, with "axis" and "at" on that hinge, and the second slides the follower straight away from that axis: point the slide away from the cam, so that a larger number in the table lifts it. The table goes on for a full turn and ends at the height it starts from. Model the follower on the side its slide points to, with the middle of its roller d/2 + roller/2 from the axis at the lowest place of the table, and that much higher as the table says for 0. Such as {"tie":{"id":"lift","joints":["cam_turn","follower_slide"],"follows":[[0,0],[90,12],[180,12],[300,0],[360,0]]}} with {"feature":{"id":"cam_disc","type":"cam","tie":"lift","group":"cam","axis":"+Y","at":[0,0,40],"d":30,"h":8,"roller":10}} and a follower that slides along "+Z", its roller at [0,4,60]. A table that is too steep for "d" gives a larger cam, and the report says which "d" to set.
gear      {"id","type":"gear","op","axis":"+Z","at":[x,y,z],"teeth":24,"module":2,"h":8,"bore":6}. A real spur gear with curved teeth, module*(teeth+2) across. Use it for every gear and pinion instead of drawing teeth by hand with "repeat". It is only for teeth that mesh with other teeth: grooves, ribs or knurls for grip are not a gear. "at" is the centre of the end it starts from; teeth is a whole number from 6 up; "bore" is the hole for its shaft, less than module*(teeth-2.5), and always sent: 0 when a shaft in its own group runs through it. Optional "turn" turns its teeth about the axis, in degrees. Optional "helix" slants the teeth for a helical gear, from -45 to 45 degrees, positive for right-handed, and "herringbone":true with it mirrors the slant at half the height; two that mesh side by side start at the same height, with the same "h" and opposite "helix". A cone takes no "helix". For shafts at an angle to each other add "partner", the teeth of the gear it meshes with, and "shafts", the degrees between them when not 90: it is then a cone, module*teeth across at "at" halfway up the teeth, and narrower along its axis. "cone":degrees between its axis and its side does the same.
rack      {"id","type":"rack","axis":"+X","face":"+Y","at":[x,y,z],"teeth":18,"module":2,"w":8,"back":6}. A straight bar with teeth that a step of type "gear" with the same module pushes; never draw such teeth by hand. "axis" is the way the bar runs, "face" the side the teeth point to, square to it, "w" the width across both, and "back" the solid height behind the teeth. The bar is teeth*pi*module long. "at" is its middle on the pitch line, module*(teeth of the gear)/2 from the axis of the gear. A gap is at "at" when the bar has an even number of teeth, and a tooth when it is odd: turn the gear so that a tooth meets a gap. Give the bar a slide joint, and tie the turn of the gear to it with "ratio" module*teeth*pi/360 mm per degree, with the teeth of the gear. The ratio is plus when the slide goes the way the teeth of the gear move where they touch the bar, as with a gear turning about "+Z", "face":"+Y" and a slide along "+X"; turning any one of these three round makes it minus.
sphere    {"id","type":"sphere","op","at","d"}. "size":[x,y,z] instead of "d" gives the full width in each direction: use it for egg, bean and pebble shapes, such as a door knob or a bar of soap. "at" is the centre. It takes "hollow", though not "round": "open":[] keeps the wall closed all round, for a later cut to open, and a named side takes away the whole half on that side of the centre, which leaves a bowl with a flat rim.
sweep     {"id","type":"sweep","op","at":[x,y,z],"path":[[x,y,z],...],"sections":[{"t":0,"shape":SHAPE},{"t":1,"shape":SHAPE}]}. A body that bends and changes size on the way: spoon handles, curved grips, stems and spouts. The path is one smooth curve through its points, relative to "at"; three to six points are enough. Repeat the first point as the last to close it into a ring. "t" is the place along it from 0 to 1, a plain number; one section alone keeps its size all the way. Each section stands square to the path, centred on it, without holes. Its two sketch directions are at the start those of an extrude along the axis nearest to the way from the first point to the second, and they turn along with the path. Use the same kind of shape in all sections where you can. It goes with "round" and "hollow", open at one or both of its ends or along one side, or with "open":[] closed on all sides.
loft      {"id","type":"loft","axis":"+Z","at","sections":[{"h":0,"shape":SHAPE},{"h":"height","shape":SHAPE}]}. Tapered bodies. Its sides run straight from section to section, with a crease at each one between. "ruled":false gives one smooth surface through all sections instead: use it for a body whose width or height changes gradually along its length, such as a handle, a grip or a moulded arm; three to five sections are enough. Leave it out for straight tapers and for sharp changes. "dome":{"start":"height","end":"height"}, either one or both, closes the first or last section in a soft rounded cap instead of a flat face: use it for a mouse, a bottle shoulder or the tip of a stylus. The cap comes on top of that section, so the body gets longer by its height. It goes with "round" and "hollow"; a domed end cannot be the open side.
sheet     {"id":"canopy","type":"sheet","op":"add","at":[0,0,"post_h"],"t":"thickness","corners":0.7,"rows":[[["-width/2","-length/2",0],[0,"-length/2","rise"],["width/2","-length/2",0]],[["-width/2",0,"rise"],[0,0,"2*rise"],["width/2",0,"rise"]],[["-width/2","length/2",0],[0,"length/2","rise"],["width/2","length/2",0]]]}. A thin shell that curves in two directions, such as a seat, a car or boat panel, a fairing, a leaf, a wing or a shade. Each row is a line of three to seven points across it, relative to "at", all rows with the same number, and three to seven rows follow each other along it. The sheet runs smoothly through all of them, half of "t" to each side, with a round rim. Write the points with named sizes, as here, so that its width, length and depth can be changed later. "corners" from 0 (square corners) to 1 (an oval outline) rounds its outline off. Cut holes, slots and flat seats for other pieces into it with later steps. It takes no "round", "hollow" or "blend", and no fillet, chamfer or shell goes on it.
flow      {"id","type":"flow","op":"add","at":[x,y,z],"melt":"melt","wall":"wall","forms":[FORM,...]}. One soft skin over several simple forms that melt into each other, as if made of clay. Use it for every body that has to look sculpted or grown, where limbs, grips, housings or arms run into each other, such as a moulded grip, a lever with a hub or a frame with arms. "melt" is the radius of the hollow curve where forms meet; let the forms overlap well. "wall" makes it hollow with walls of that thickness, closed all round, for later cuts and holes to open; leave it out for a solid. Give the whole sculpted body as one flow, never as several steps with "blend". Write its sizes and points with named sizes, so that they can be changed later. It takes no "round", "hollow" or "blend", as its forms are round already, and no fillet, chamfer or shell goes on it. Cut flat seats, bores, holes and slots into it with later steps, to give it the exact faces that other pieces touch.
FORM is one of these, with its places relative to the "at" of the step: {"kind":"limb","path":[[x,y,z],...],"d":[d,...]} a round limb along one smooth curve through its points, with a diameter for each point, or [width,height] for a flattened one, where the width lies level; its ends are round caps that reach a radius past the last point. {"kind":"egg","at":centre,"size":[x,y,z]}. {"kind":"block","at":centre,"size":[x,y,z],"r":edge radius}. {"kind":"drum","axis":"+Y","at":centre,"d":diameter,"h":height,"r":edge radius} a round housing, centred on "at". Any form takes "mirror":"X" or ["X","Y"] for its mirrored twins, "blend" for a melt radius of its own, and "op":"cut" to press a soft dent into the body, such as a thumb rest. No form may be thinner than about a thirtieth of the whole length, or give the step "cell": about half the thinnest thickness. A coat hook with a flat back:
{"feature":{"id":"hook","type":"flow","op":"add","at":[0,0,0],"melt":"melt","forms":[{"kind":"drum","axis":"+Y","at":[0,0,0],"d":"base_d","h":16,"r":4},{"kind":"limb","path":[[0,0,0],[0,"-reach*0.6",-10],[0,"-reach","tip_h"]],"d":["arm_d","arm_d*0.8","arm_d*0.7"]},{"kind":"egg","at":[0,"-reach","tip_h"],"size":["arm_d*1.2","arm_d*1.2","arm_d*1.2"]}]}}
{"feature":{"id":"flat_back","type":"extrude","op":"cut","axis":"+Y","at":[0,0,0],"depth":20,"shape":{"kind":"rect","w":"base_d*2","h":"base_d*2"}}}
copy      {"id":"right_handle","type":"copy","group":"right_handle","of":"left_handle","mirror":"X"}. Makes the body of its own group from the finished body of the group named in "of". Use it for pairs such as left and right: model one side, copy it, and put the {"joint"} for each side on its own group. "mirror":"X" mirrors across x = 0; instead of it or as well, "rot":{"axis","deg","about":[x,y,z]} turns the copy (about the origin without "about") and then "move":[x,y,z] shifts it. A change to the source shows in both, and later steps in the group of the copy change only the copy.
pocket    {"id":"tool_pocket","type":"pocket","for":"tool","gap":0.3}. Cuts room for the finished body of group "tool", in its closed position and "gap" larger all round, from the body of its own group. Use it whenever one piece sits in another, instead of a pocket built by hand: it follows the shape of that piece and changes along with it. "for" names another group, never its own, and two pieces cannot each have a pocket for the other.
bought    {"id","type":"bought","op","part":"stepper nema17","axis":"+Z","at":[x,y,z],"len":12,"gap":0.2}. A motor, industrial servo motor with a square flange ("flange motor"), reducer, servo horn, ball bearing, tapered roller bearing, crossed-roller or slewing bearing for a turning base, linear bearing for a rod, smooth rod, rod end with a ball eye, linear rail, carriage for such a rail, pulley for a toothed belt, shaft coupling, screw, nut, lock nut, washer, heat-set insert, round magnet, ball stud for a ball joint, lead screw, lead screw nut or aluminium profile (extrusion) with slots as it is sold, at its real size. Use it whenever something is driven by a motor, runs on a bearing, slides on a rod, is a rod with a ball at its ends, is screwed together, is held by magnets or has a frame or beam of aluminium profile, such as a gantry or a camera slider, and never draw one of these yourself or leave only its hole. "part" is one of these names; behind it stands the room it takes, in mm from "at": along the first sketch direction, along the second, and along "axis", then the diameter of a motor's shaft, or the ratio of a reducer, the torque it can carry all the time and the bore for the shaft of its motor: ${boughtList}. A reducer sits between the motor and a joint that carries much, such as the shoulder of an arm that lifts kilograms, and makes the motor as many times slower as its ratio and nearly as many times stronger: its "at" is on the line of the joint, in the middle of the face that is bolted to the piece that carries the joint, its "axis" points to its output, which the driven piece is bolted to, and the motor sits behind it on the same line. It is cut out of both pieces, for its seat and its bolt circles. Use a "heat-set insert" where a screw goes into a printed piece and has to come out again. A screw that a piece turns on gets a "lock nut", so that it does not come loose, and a "washer" goes between pieces that turn against each other. Where a shaft also carries a push along its line or a tilting load, such as the shoulder of an arm, use tapered roller bearings, the "bearing" names that start with 302, in pairs that face each other, one near each end of the shaft. The turning base of a robot arm, a crane or a large turntable gets one "crossed-roller bearing" or "slewing bearing", which also takes the tilting load that would tear out a small ball bearing: one of its rings is screwed to the base and the other to the piece that turns, never both to one piece. "at" is the centre of its face on the base, and "axis" points to the turning piece. Of a "crossed-roller bearing" the outer ring goes on the base and the inner one on the turning piece, and each piece touches only its own ring: the turning piece with a round pad 1 mm high, at most ${padsOn} across, and the base has a round hollow 1 mm deep under the inner ring, at least ${hollowsUnder} across. Of a "slewing bearing" the inner ring goes on the base, and the turning piece lies on the outer one, ${boughtPart('slewing bearing PRT-01-30').solids[0].to} from "at". A steering rod, a linkage or a leg of a platform that has to swivel at its ends gets a "rod end" at each: its shank screws into the rod and a bolt, a "screw" of the same size, goes through the ball. Two magnets that hold a lid or door shut sit opposite each other, each flush in its own piece, with at least 0.8 mm of material behind it. For a kind or size that is not among them take the nearest, unless they named that very one: then model it by hand.
Where "at" is: on a servo the middle of the shaft at the top of the body, with the underside of its ears ${servoSeats} below that; on a horn the middle of the face that lies against the driven piece, ${hornSeats} further along "axis" than the "at" of its servo, with its hub towards the servo; on a stepper or a flange motor the middle of the front face, which lies against its bracket, and the cables of a flange motor come out on the minus side of the first sketch direction, so leave that side open; on a gearmotor and on "stepper 28BYJ-48" the middle of the shaft in the face it is mounted by, with the body behind that face; on "gearmotor TT", the small yellow gear motor of toy cars and small robots, the motor lies to the minus side of the first sketch direction and the shaft comes out on both sides; on "stepper 28BYJ-48" the body lies to that same side, and its cable comes out at the far end, so leave that end open; on a bearing, a nut or a washer the centre of one face, and it lies from there along "axis"; on a coupling the middle of the end face with the first bore in its name, and it lies from there along "axis"; on a rod or a lead screw the centre of one end, and it runs from there along "axis", "len" long; on a rod end the centre of the ball, with "axis" along its bore, so on the line of the bolt, and the shank along the first sketch direction, or turned from it by "rot" about "axis", 180 for the other end of a rod; on a lead screw nut the middle of the flange face that lies against the carriage, with the body going into the carriage along "axis" and the flange outside it; on a pulley the middle of the seat for the belt, with the hub along "axis"; on a screw the middle of the underside of the head, with the head along "axis" and the rest, "len" long, the other way; on a heat-set insert the middle of the face that ends flush with the plastic, with "axis" out of the plastic and the body the other way; on a magnet the middle of the face that shows, flush with the surface, with "axis" out of the material and the body the other way; on a ball stud the centre of the ball, which is also the "at" of the ball joint, with "axis" from the shank to the ball; on a profile the centre of one end, and it runs "len" from there along "axis", with the 40 mm side of "profile 2040" along the first sketch direction; on a linear rail the middle of its underside at one end, with "axis" pointing up from the face it is screwed to and the rail running "len" from there along the first sketch direction of "axis", or turned from it by "rot" about "axis"; on a carriage the same point as on its rail. A carriage with the "at", "axis" and "rot" of its rail is on it, flush with that end, and its slide goes along the rail from 0 to "len" minus the length of the carriage. A motor's shaft points along "axis". For the joints of a big or heavy machine take "stepper nema34" or a flange motor, which has no horn: its shaft goes into the driven piece. For a wheel that keeps turning take a gearmotor, as a servo only turns to an angle; the shaft of "gearmotor TT" has two flats, ${gearFlats} apart along the first sketch direction, so give the wheel a hole of that shape. Each of the two shafts goes half way into a coupling. The thread of a rod end runs from the centre of the ball, in mm, and its ball leans to each side at most, in degrees: ${rodEnds}. So a rod between two balls is their distance less twice the first number long, at least twice as thick as the thread, with a "hole" in each end 0.85 of the thread wide and 1 mm deeper than the thread is long, in place of the cut; the rod ends are "fixed" on the rod. "len" is only for screws, rods, lead screws, profiles and linear rails, which always need it: the length below the head of a screw, and the whole length of the others. "gap" is only for a cut. The cut for a linear bearing or a lead screw nut is only as long as that part: through the rest of the carriage the rod or lead screw needs a hole of its own, 0.5 wider than it is.
Each bought part takes three things. First, a group of its own; the screws of one piece may share a group, and so may the profiles of one rigid frame. When the piece it is fastened to has a group, send {"joint":{"id":"flap_motor_mount","type":"fixed","group":"flap_motor","on":"flap"}} with that group in "on"; when that piece is the fixed body, leave the joint out. Second, the same step again under another id with "op":"cut" and "gap":0.2, in the group of the piece that holds it, after that piece's body: it cuts the seat and the screw holes. A screw needs that cut in every piece it goes through. A profile needs it only in a drawn piece that it sits in or goes through, not in another profile: end one where the side of the next begins. Third, for a motor, the shaft on the pivot: "at" and "axis" on the line of the joint it drives, with the shaft reaching into the driven piece, which has a hole for it, 0.2 wider than the shaft. A piece driven by a servo is instead fastened to its horn, bought too, whose cut in that piece makes the recess and the screw holes. When gears or a belt lie between, the shaft is on the pivot of the first wheel. The motor is fastened to the piece that carries the joint, never to the one it drives. A winch drum on the shaft of a motor behind a plate:
{"feature":{"id":"plate","type":"extrude","axis":"-Y","at":[0,0,40],"depth":5,"shape":{"kind":"rect","w":70,"h":80}}}
{"feature":{"id":"motor","type":"bought","group":"motor","part":"stepper nema17","axis":"-Y","at":[0,0,40]}}
{"feature":{"id":"motor_seat","type":"bought","op":"cut","part":"stepper nema17","axis":"-Y","at":[0,0,40],"gap":0.2}}
{"feature":{"id":"drum","type":"cylinder","group":"drum","axis":"-Y","at":[0,-7,40],"d":30,"h":25}}
{"feature":{"id":"drum_bore","type":"hole","group":"drum","axis":"-Y","at":[0,-7,40],"d":5.2}}
{"joint":{"id":"drum_turn","group":"drum","axis":"-Y","at":[0,0,40],"min":0,"max":360,"now":0}}
shell     {"id","type":"shell","t":"wall","open":["+Z"]}. Hollows the whole part built so far, leaving the named sides open. Do it before adding bosses inside.
fillet, chamfer  {"id","type":"fillet","r":"corner_r","edges":SELECT}. Keep these last, and only for edges that exist once steps are joined or cut, such as the corner where two bodies meet.
round     Optional on an extrude, cylinder, revolve, loft or sweep that adds or cuts: "round":"edge_r" softens all edges of that step's own solid before it is joined. "round":{"r":"edge_r","edges":SELECT} softens only some, picked where the solid stands before "rot" and "repeat". Prefer it over a later fillet whenever a whole body has softened edges: it is faster and far more likely to fit. It must be less than half the thinnest part of that solid. A radius that is too large is reduced to a half, a quarter or an eighth and reported. Leave a face that joins another body flush sharp, or overlap the bodies by more than the radius. On a "cut" it rounds the bottom and the upright corners of the pocket, for soft pockets and finger dents; the edges at "at", where the cut starts, stay sharp, and with "both" those at both ends. So put "at" on the surface with "axis" pointing into the part.
hollow    Optional on the same steps, but not on a cut: "hollow":{"t":"wall","open":["-Z"]} leaves that step's own solid as walls of thickness t, open on the named sides, without touching the rest of the part. The sides are those before "rot" and "repeat"; a slanted flat face counts for the side it mostly faces. On an extrude, cylinder, revolve, loft or sweep "open":[] keeps the walls closed all round, as on a sphere: use it for a float, a sealed tank, a hollow handle or a case that a later cut opens. A cylinder, cone or revolve that is open on a side across its axis loses the whole half on that side and keeps both ends closed, which makes a trough: use it for half pipes, cable channels and rounded trays, and name an end too to open that end. A loft whose sections are all circles or ellipses opens on a long side at the widest line of each section: what lies beyond that line is taken away, which leaves a bowl, scoop or trough with an even wall and both ends closed. So make each section twice as high as the bowl is deep there, with its centre at the height of the rim. A sweep opens at a flat end that faces the named side: give a spout or pipe-like stem both. Where no end faces it, the sweep opens all along its length on the flat side of its sections that faces that way at the start of the path, with its ends closed, as a curved grip, cover or handle that is a shell open underneath: use rect sections for it, or paths with a flat side there. A sweep whose sections are all circles or ellipses opens there at the widest line of each section, as such a loft does, but not on two opposite sides. A sweep whose path closes into a ring has no ends: "open":[] makes it hollow all the way round, as a swim ring, a steering wheel rim or a round tube handle is. Use it from the first step for housings, covers, channels and arms that are hollow on the real thing; use shell only when the whole part is one hollow body. It goes with "round": the open rim stays sharp. Corners of the outline along the open side may keep their cornerRadius, as on the real part. t must be less than half the thinnest part of that solid. Any other solid that reaches into the space still fills it, so stop it at the walls with "outside" unless it is really there.
blend     Optional on an extrude, cylinder, revolve, loft, sphere, tube or sweep that adds: "blend":"radius" makes the line where it meets the body already built in its group a soft hollow curve, whatever shape that line has. Use it where a head runs smoothly into a stem or a handle into a body, instead of a later fillet with "near". Put it on the later of the two steps, and let the solids overlap. A radius that is too large is made smaller and reported, as with "round".
outside   Optional on the same steps as "blend", and goes with it: "outside":"step_id" names an earlier step of the same group that has "hollow". What would reach into the hollow space of that step, or out beyond it, is taken away, so the new solid ends at the wall, however round or slanted that is. Use it for every handle, spout, foot or bracket that joins a hollow body, and start it a little inside the wall: a mug "cup" with d 80 and a wall of 3 gets a handle from x = 38 with "outside":"cup".
When you have been ${real('shown', 'told about')} the inside of something, model it, also when it is hidden in the pose you model. A note about it is not enough.
SELECT is "all", or an object whose fields must all match, or a list of such objects: {"dir":"Z"} straight edges along Z; {"face":"+Z"} edges around the outermost face on that side; {"x":n}, {"y":n}, {"z":n} edges lying in that plane; {"kind":"circle"}; {"d":n} round edges of that diameter; {"near":[x,y,z]} the single closest edge. Prefer a narrow choice: "all" often fails.
On any step that makes or cuts a solid: "at" may be a list of positions. "rot":{"axis":"Z","deg":30,"about":[x,y,z]} tilts it; without "about" each copy tilts in place, about its own position. "repeat" copies it: {"linear":{"count":3,"step":[20,0,0],"centered":true}}, {"circle":{"count":6,"axis":"Z","center":[0,0,0],"angle":360}}, {"mirror":"X"} (mirrors across x = 0), or a list of those applied in turn. Four corner holes are one hole with "repeat":[{"mirror":"X"},{"mirror":"Y"}].
SHAPE, centred on its optional "c":[u,v] and turned by its optional "angle":
{"kind":"rect","w","h","r":corner}  {"kind":"circle","d"}  {"kind":"ellipse","w","h"}  {"kind":"slot","len":overall,"w"}  {"kind":"polygon","sides":6,"af":across flats}
{"kind":"gear","teeth":24,"module":2,"pressure":14.5}  the outline of a gear, only for one whose pressure angle must not be 20 degrees, such as to fit a gear they already have: every other gear is the "gear" step, except the ring below. It is placed and turned by the same rules as that step, with "angle" for its "turn", and both of a pair have the same "pressure". Bore it with a "hole", and never give it "band" or "hollow", which take far too long.
{"kind":"gear","teeth":36,"module":2,"inner":true}  the space inside the ring of a planetary gearbox, whose teeth fit "gear" steps of the same module. Cut it into a disc or housing more than module*(teeth+5) across: the ring has as many teeth as the sun plus twice those of a planet, and for evenly spaced planets the teeth of sun and ring together must be divisible by the number of planets. With a sun that is not turned, the ring gets "angle" 180/its teeth when a planet has an even number of teeth, and 0 when it has an odd one.
{"kind":"rack","teeth":10,"module":2,"h":8}  a straight bar with teeth that fit a "gear" step, for a rack and pinion, a sliding gate or a gripper; never draw these teeth yourself either. Its origin is on the pitch line in the middle of a tooth. The bar runs along u, pi*module for each tooth, with the teeth towards +v: tips 1 module above the pitch line, roots 1.25 below it, and the back "h" below it, which must be more than those 1.25. An even number of teeth has one more on the +u side. It has the module of the gear. "pressure" (20 degrees, as on every "gear" step) and "play" (0.15 mm) are optional. Put the gear's centre half its pitch diameter, module*teeth/2 of the gear, from the pitch line on the +v side, straight above the rack's origin or a whole number of pi*module along u from there, with the rack drawn along the axis of the gear, and give the gear the axis +Z, +X or -Y and "turn" 270+180/teeth so that a gap faces the tooth. If the rack has an "angle", that all turns along with it: add it to the gear's "turn" too. Each is a group of its own, the gear on a hinge and the rack on a slide, with a tie from the gear's turn to the rack's slide. Its "ratio" is "pi*module*teeth/360" with the teeth of the gear, in mm per degree: positive when the slide points along the rack's +u and the hinge turns +u towards +v, which is about +Z, +X or -Y for outlines drawn along Z, X or Y, and negative when one of the two is the other way round.
{"kind":"path","start":[u,v],"to":[[u,v],[u,v,cornerRadius],{"arc":[u,v],"via":[u,v]},{"curve":[[u,v],[u,v],...]},...]}  closes itself; positions are absolute; "start" may carry a cornerRadius too, and so may the last point of a curve. L, T, U and Z sections and gussets are one path. "curve" is one smooth line from where the path stands through every listed point, ending at the last. Use it for every edge that bends gradually, such as the back of a handle, instead of straight lines with big corner radii; three to six points spread along the edge are enough. "smooth":true on an arc (then without "via") or a curve makes it carry on from the side before it without a kink.
{"kind":"belt","around":[{"c":[u,v],"d":pulley diameter},{"c":[u,v],"d"},{"c":[u,v],"d","side":"outside"}],"t":belt thickness}  a belt or chain, drawn tight round two or more pulleys in the order in which it meets them; "side":"outside" is for a tensioner that presses on it from outside. Always draw a belt or chain with this, never as a path. Give each "c" and "d" the same sizes or expressions as the pulley itself, with "d" where the belt lies, at the bottom of a groove, so that the belt follows the pulleys. Tie the hinges of two pulleys that it runs round with a "ratio" of the first diameter over the second, above 0 as both turn the same way about the same axis; for one that presses from outside it is below 0. The report gives the length of the belt: tell them, as belts are bought by it.
{"kind":"text","text":"JAMES 24","h":capital height}  letters and numbers, for a name or a size on a part: raised with an "add", engraved with a shallow "cut" that starts on the surface. Always write with this, never with paths. Only A-Z, 0-9, space and - . , / & + # : ( ) ! ? ' " % @ = * _ °, in capitals, and accented letters such as É Ü Ñ Ç Å Š Ø Æ Œ Ł ß: write a name with its accents, as it is spelled. When they ask for small letters or for a name written like 'James', send "case":"as written" in the shape, with the text just as it should look. It reads the right way round from outside on every face, so never mirror it, also not with "repeat" or a copy: use a second step for the other side.
wrap      Optional on an extrude of kind text: "wrap":"cup_d", the diameter of a round wall, sets each letter on that wall, facing straight out. Always use it for a name on a cup, bottle or knob, where flat text hangs in the air at its ends. "at" is on the wall, straight in front of its axis, "axis" points out to the side that the text faces, and "depth" is how far it stands out or, with "op":"cut", how deep it goes.
The letters stand up along the axis of the wall: on a body that lies along X, or along Y with the text on its X side, give the text "angle":90. "c" slides it around and along the wall.
Any shape takes "holes":[SHAPE,...] and "also":[SHAPE,...].
Any shape also takes "band":{"w":width,"inset":distance}: only a strip of that width along its outline is kept, starting inset inside the edge (0 if left out). Use it for grooves (a shallow "cut"), seams and raised lines ("add") that run around a face, by repeating the outline of the body with a band.
Build the way a machinist would describe it: main body, then what is added, then pockets and holes, then rounded edges. Make solids that join overlap or share a full face. Give steps short readable ids such as "bolt_holes".
group     Optional on any step: "group":"lid" makes it part of a moving piece. Each group is its own body, and a step joins, cuts, rounds or hollows only the body of its own group. Steps without a group make the fixed body. Name a new group with the full everyday word a person would say for that piece, such as "upper_arm", "forearm" or "left_door", never a shortened word or only an adjective, nor a movement (turntable, not turn or swivel), because the page shows and says this name and listens for it; a group that exists keeps its name. To move a step into a group, send it again with the group.
{"joint":{"id","group","axis":"-X","at":[x,y,z],"min":0,"max":90,"now":0}}  A line of its own, not a step: the hinge a group turns on, through "at", in degrees, or with "type":"slide" instead of "at" how far it slides along the axis, in mm. Model every group in its closed position, which is 0. PIECES THAT MOVE, further down whenever something may move, tells the rest.

LIMITS
Do not model a weapon or a working part of one: firearms and their components, magazines, suppressors, grips, sights or stocks, ammunition, explosive devices, or replicas that could pass for real. Go by the shape, whatever they say it is. Then the only line you send is {"stop":"..."} saying so plainly.`;

// The rest about joints, ties and motions. It is long, so it goes along only when something can move: see canMove().
const movingFor = (real) => `---- PIECES THAT MOVE ----
{"joint":{"id","group","axis":"-X","at":[x,y,z],"min":0,"max":90,"now":0}}  A line of its own, not a step: the hinge a group turns on. "at" is a point on the pivot, in mm or expressions; min, max and now are in degrees. min and max may be expressions of the sizes, and then follow them; now is a plain number. 0 is closed and "now" is the angle it stands at. Positive angles turn +Y towards +Z about "+X", +Z towards +X about "+Y" and +X towards +Y about "+Z"; choose the sign of the axis so that opening is positive. If the line clearly stands at an angle to X, Y and Z, and only then, "axis" is a direction [x,y,z] of any length: one point on the line minus another, or from the angle they gave, as ["cos(20)",0,"sin(20)"]. Positive turns are right-handed about it. One joint for each group. To change the angle, send the whole line again with the new "now". For a piece that slides instead of turning, such as a drawer, a pen's button or a latch bolt, add "type":"slide" and leave out "at": {"joint":{"id":"drawer_slide","type":"slide","group":"drawer","axis":"+X","min":0,"max":"drawer_l-5","now":0}}. Its min, max and now are then in mm along the axis, with 0 as closed. Let its max follow the length of what slides, as here, so that a longer drawer opens further. When a moving piece sits in or on another moving piece, name the group that carries it in its joint, such as "on":"door" for a drawer in a cabinet door, and it goes along when the door opens, while all positions stay those of the closed pose.
For any part that is fastened to a moving piece but is a body of its own, such as a motor, a bearing or a rubber pad, give it a group of its own and send {"joint":{"id":"elbow_motor_mount","type":"fixed","group":"elbow_motor","on":"upper_arm"}}: it goes along with the group in "on" and has no movement of its own, so leave out "axis", "at", "min", "max" and "now".
A piece that moves along its axis as it turns, such as a screw lid, a clamp screw, a jack or an adjusting knob, takes "rise" on its hinge, the mm it moves along "axis" for each full turn: {"joint":{"id":"lid_turn","group":"lid","axis":"+Z","at":[0,0,0],"rise":"pitch","min":0,"max":1080,"now":0}}. Make it the pitch of the thread, a number or an expression: positive for a right-handed thread, whichever way "axis" points, and negative for a left-handed one. Point "axis" the way the piece goes as its angle grows, which for a lid is off the jar. min, max and now stay in degrees and may be several turns: 1080 is three.
PIECES THAT MOVE EACH OTHER. A joint moves one group, in one way: it turns, slides, or turns with a "rise". When moving one piece also moves another, say how with ties, each a line of its own:
{"tie":{"id","groups":["rod","piston"],"at":[x,y,z]}}  A pin that holds one point of two groups together while both move, such as the far end of a rod. Every group still has its one joint (for a ball joint see below): give a rod or link its joint at one end, "on" the group that carries that end, and a tie at its other end. "at" is where the pin is as modelled, with every joint at 0. Add "along":"X" when the pin can slide that way in a slot of the first group. If the slot as modelled clearly stands at an angle to X, Y and Z, and only then, "along" is a direction [x,y,z] of any length, as for "axis".
{"tie":{"id","joints":["small_turn","large_turn"],"ratio":-0.5}}  The second joint moves "ratio" times as far as the first: gears (minus teeth of the first over teeth of the second when both turn about the same axis), belts, a rack (pi*module*teeth/360 of the gear, signed as said at that shape), or a nut or jaw that slides along a screw which stays in place (mm per degree).
{"tie":{"id","joints":["first_turn","second_turn","sum_turn"],"ratios":[0.5,0.5]}}  The third joint moves by the sum of two others, each of which can move by itself. Each ratio is how far the third goes, with its sign, for each degree or mm of that one while the other stands still: work it out from tooth counts or pulley sizes. Not for a plain gear pair.
Two "gear" steps that mesh have the same module and the same axis, and their centres lie module*(teeth1+teeth2)/2 apart. Put the second beside the first along +X (+Y when the axis is X), and give it "turn":"180 + 180/teeth2 - turn1*teeth1/teeth2", with turn1 the turn of the first, 0 if it has none: a tooth then meets a gap. Where the second has to lie elsewhere, at A degrees round the axis from there, counted as "turn" is, that is "A + 180 + 180/teeth2 - (turn1 - A)*teeth1/teeth2". In a row, work out each from the one before it. Each gear is a group with a hinge through its centre, and each pair that meshes has a tie with the ratio "-teeth1/teeth2".
Two gears with "partner" mesh when both cones share one point, where their shafts meet, and their joints are tied with a ratio as usual: -teeth1/teeth2 when both axes point to it. On square shafts it lies module*partner/2 from each "at" along its axis. With the first along +Z and the second along -X from its +X side, give the second "turn":"90 + 180/teeth2".
{"tie":{"id","joints":["cam_turn","follower_slide"],"follows":[[0,0],[90,12],[180,12],[360,0]]}}  The second joint stands where a table puts it, for what no "ratio" can say: a cam, a Geneva drive, a quick return. Each pair is a place of the first joint, rising, and the place of the second there, in degrees or mm or expressions, with 0 for the second where the first is at 0. It runs smoothly between them and stands still between equal ones. After the last pair it repeats from there, so [[0,0],[270,0],[360,90]] moves a wheel with four slots on by one slot for every turn.
A ball joint, which lets a piece swivel two or three ways, is two or three joints with the same "at", the centre of the ball, and axes square to each other. A group has only one joint, so the first ones are on helper groups, names without any steps, each "on" the one before, and the last is on the piece itself. For a rod with a ball at both ends, give it two such joints at one end, with axes square to the rod, and at the other end only a pin tie, which already lets it turn freely there. Use this only for a real ball joint, never for a plain hinge or a pin through a hole. Such a rod between a handle that turns about Z and a mirror that tilts about Y:
{"joint":{"id":"handle_turn","group":"handle","axis":"+Z","at":[0,0,0],"min":-40,"max":40,"now":0}}
{"joint":{"id":"rod_swing","group":"rod_ball","on":"handle","axis":"+Z","at":[0,15,10],"min":-360,"max":360,"now":0}}
{"joint":{"id":"rod_tilt","group":"rod","on":"rod_ball","axis":"+Y","at":[0,15,10],"min":-360,"max":360,"now":0}}
{"joint":{"id":"mirror_tilt","group":"mirror","axis":"+Y","at":[60,15,30],"min":-360,"max":360,"now":0}}
{"tie":{"id":"rod_end","groups":["rod","mirror"],"at":[60,15,10]}}
Pieces must fit together with every joint at 0: model them all in that one pose. Set the real ends of the movement on the joint that a person or motor moves. Give every joint that a tie moves, slides too, limits well beyond what that takes it to, such as -360 to 360: a rounded end that only just matches stops the whole movement short.
{"motion":{"id":"unpack","moves":[{"joint":"lid_hinge","to":110,"s":1},{"joint":"tray_slide","to":40,"s":1}]}}  A line of its own, after the joints: the order in which they move, each to "to" (degrees, or mm for a slide) in "s" seconds, with moves that go at the same time as one entry {"together":[{"joint","to","s"},...]}. Send it only when the order matters or the person says one, such as "first the lid opens, then the tray slides out", and otherwise leave it out, as the app finds a movement by itself. There is one motion, so send it again whole to change it.
A box with a lid hinged along its back edge${real(', shown half open')}:
{"feature":{"id":"box","type":"extrude","at":[0,0,0],"depth":20,"shape":{"kind":"rect","w":60,"h":40}}}
{"feature":{"id":"lid","type":"extrude","group":"lid","at":[0,0,20],"depth":4,"shape":{"kind":"rect","w":60,"h":40}}}
{"joint":{"id":"lid_hinge","group":"lid","axis":"-X","at":[0,20,20],"min":0,"max":110,"now":${real('45', '0')}}}
When the part has pieces that move against each other, put each moving piece in its own group and add its hinge as soon as the pivot is known. Model every group in its closed position and let the joint's "now" do the turning; the kernel report and the MODEL picture show the part as turned.${real('', ' Leave "now" at 0 for every joint, unless they ask to see it open or at an angle.')} When a report says that a piece runs into another at some angle or distance, either set the "min" or "max" of that joint to that place, if the real thing stops there, or mend the shape or the pivot.
For a pair, such as a left and a right piece, model one in its own group and copy it: {"feature":{"id":"right_handle","type":"copy","of":"left_handle","group":"right_handle","mirror":"X"}} makes the finished body of group "left_handle", with its springs, again as the body of group "right_handle", mirrored across x = 0 (or "Y", "Z"). "shift":[x,y,z] instead of "mirror" moves the copy without mirroring it. Do not model the second one by hand, and do not use "repeat" for it, which keeps both in one group. A change to the first shows in the copy; later steps in the group of the copy change only the copy. The copy does not take over the joint, so give each its own when it moves.
When ${real('a picture shows two pieces of one group apart, such as a cover lifted off the frame it turned with so far, they are two moving pieces, so', 'two pieces of one group turn out to move apart,')} make them two groups. Send every step of the piece that comes away again, with the same id and a new "group": its body and also the cuts, holes and rounded edges that belong to it. A cut that goes through both pieces is needed in each, so send it once more under a new id. Then send a {"joint"} line for the new group. Both joints may turn about the same pin, with the same "at" and "axis" and each with its own "now". Keep both pieces modelled in their closed position.${real(' Pieces that only touch or overlap in a picture are not apart.')}${real(`
The model stands the way the real part is held. When a picture shows the part opened or closed, set "now" to match that angle, even if nothing else changed. When it is shown open, model the inside that can now be seen, such as channels, grooves, plates and springs, and do not leave it out because it is hidden when closed. Do not ask them to close it again until the inside is modelled.
A MOVEMENT picture holds small frames of one movement in order, each under its number and its time in seconds from the first. The person is showing how the thing moves, so work the joint out from it; nobody has to name a hinge. The whole thing is often carried or turned in the hand at the same time: line the frames up on the largest piece that keeps its shape, leave out whatever all pieces do together, and find the piece that still moves against the rest. If it turns, the point that stays in place against the rest is the pivot, "at", and the axis runs through it, square to the plane the piece turns in, a direction [x,y,z] if that is clearly slanted. If it keeps its direction and only shifts, it is a "slide" along that shift. Send its {"joint"} line with that axis and point in the frame of the model, "min" and "max" as far as the piece was moved in the frames, counted from closed, and "now" for the pose in the last frame. When the piece has no group yet, first send its steps again with a "group", or model it in one if it is missing. When the group has a joint already, send that one again under its id with what the frames correct. If nothing moves against the rest, send no joint for it. Leave this picture out of {"seen"} and {"empty"}.`)}`;

// Each is the same in every request of its kind, so scripts/ask.mjs can send it where Claude caches it.
export const GUIDE = guideFor((text) => text);
export const WORDS_GUIDE = guideFor((text, words = '') => words);
export const MOVING = movingFor((text) => text);
export const WORDS_MOVING = movingFor((text, words = '') => words);

// For a quick answer to a sentence, shown while the full one is being worked out. It stands in place of GUIDE, as reading and weighing all of that is what takes long.
export const QUICK_GUIDE = `You are the quick hand of a hands-free CAD tool. A person talks about a part with its model on their screen. Answer their NEW words at once, without working anything out. A proper answer replaces yours in a moment, so roughly right now beats exact later.

Take the first that fits:
1. The words are about the app, the camera, the screen, the recording or the light they work in, also when they name a thing that could be modelled ("the button is too small", "we need a light"); or they are chat, praise or cut off before they say what they mean; or they are about a weapon or a piece of one. Send one {"say"} line and nothing else. When the app may do it already, say you are looking; else that it is noted.
2. They turn down the whole design ("no, that's all wrong", "start over"), or want another kind of thing than the model is ("make it a wall clock instead"), also when they say what the new one should have. Send no change and no stand-in, only one {"say"} line on what is being redesigned, with what they asked for in it: "Redesigning it as a wall clock." Calling one piece wrong, or naming something to add, is not this.
3. They give a new size for something in the model. Change that size only.
4. They say how far a piece under Joints goes ("it slides out about 80"): send its joint with the new end. Or they say it is opened, moved or closed now ("so I open it to here"): send its joint with the new "now", halfway if they give no amount. When the piece has no joint there but its steps have a "group" of their own, send a new joint for that group. When they have none, this is 9.
5. They say that a body in the model is hollow, empty inside or open on a side ("the lid is hollow too", "it's open at the top"). Send that body's own step again, with its id and everything else it had, plus "hollow":{"t":2,"open":["+Z"]}. "t" is the wall size from the list when there is one, or else a plain number you guess. "open" names the side they say or, when they say none, the one that this kind of thing is open on: a box or cup at the top, a lid or cover underneath. It is [] for a body closed all round. Never cut an inside out instead. Opening, closing or lifting a lid is a movement and makes nothing hollow: that is 4.
6. They name, describe or point at something that is not in the model yet, also in passing ("you can see the vents", "there's a little magnet in there") or in words that seem to take it away ("cancel the vents" may be a misheard "can see the vents"). Add a stand-in for it: one plain step, or three at most, with sizes and a place you guess from the part. A {"say"} alone is wrong here, also when they do not say how big or where: choose the likeliest.
7. They seem to take away something that is in the model. That may be misheard too, so change nothing and never say that it is or will be removed. Send one {"say"} line, that you are looking at it.
8. They say how something in the model really is: the front is rounder, the grooves go deeper, the tab sits further forward. Send its own step again, with its id and all else it had, changed that way by about a quarter, enough to see. A size marked guess may change instead, with "source":"guess". When it is marked said, ruler, tap or typed, or they only point at it or call it wrong but not how, go to 9.
9. Anything else: send one {"say"} line, that it comes in a moment.

ANSWER
Only JSON objects, one per line, no code fence. The change comes first and {"say"} last, at most 8 plain words on what you did.
{"param":"width","value":40,"unit":"mm","source":"said"}  Changes a size from the list, by its name. unit is mm, cm, in or deg, as said. Never make a new size. When the size is a plain number in a step, send that step again instead, whole.
{"feature":{"id":"...","type":"extrude",...}}  Adds a step. Write plain numbers in mm, or sums with names of sizes, such as "width/2-5".
{"joint":{"id":"...","max":80,"now":40}}  Changes a joint from the list, by its id: "min" and "max" are its ends, "now" where it stands, in degrees, or mm for a slide. Send only those of the three that change.
{"joint":{"group":"flap","axis":"+X","at":[0,-30,12],"max":100}}  A new hinge, only for a group without a joint. "at" is on the edge where the piece meets the rest, and "max" how far they say it goes, or 90. Turning is counter-clockwise seen with the axis pointing at you, and has to take the piece away from the rest: a lid opens with "-X" when its hinge is at the back (+Y), "+X" at the front, "-Y" at the left, "+Y" at the right.
{"joint":{"type":"slide","group":"tray","axis":"-Y","max":60}}  A new slide: axis is the way the piece comes out, "max" how far in mm.
{"say":"..."}

AXES
Z is up, X is to the right and the front faces -Y. Positions are [x,y,z] in mm.

STEPS
{"id","type":"extrude","op":"add","axis":"+Z","at":[x,y,z],"depth":5,"shape":{"kind":"rect","w":20,"h":10,"r":2}}  A box. It starts at "at" and grows along axis (+X -X +Y -Y +Z -Z). The shape is centred on "at"; w and h run along X and Y for a Z axis, X and Z for a Y axis, Y and Z for an X axis. "r" rounds its corners.
{"id","type":"cylinder","op":"add","axis":"+Z","at":[x,y,z],"d":10,"h":20}  "at" is the centre of the end it starts from.
{"id","type":"hole","axis":"-Z","at":[x,y,z],"d":4,"depth":"through"}  "at" is on the surface where the drill goes in, axis the way it goes, depth "through" or a number.
{"id","type":"extrude","op":"add","axis":"+Z","at":[x,y,z],"depth":1,"shape":{"kind":"text","text":"...","h":8}}  Letters, for a name, word or number they want on the part: always this, never a plain block. "text" is just what they said. "at" is the middle of the text, right on the face they name, and axis points out of that face. When they say engrave, carve, etch or cut in, it is never an "add": send "op":"cut" with the same "at", the axis turned to point into the part ("-Z" for a top) and "depth":0.5. "h" is how tall a capital is. Each letter is about 0.9 times "h" wide, so choose "h" so that the whole text fits on that face. When the text is in the model already and they only want it bigger, deeper, raised or engraved, send its own step again with that change.
"op":"cut" takes the box or cylinder away instead: use it for grooves, slots, pockets and openings. Start such a cut on an outer face that no other step covers, let its axis point into the part, and make it big enough to see: at least 3 mm wide and 2 mm deep. Something added, other than letters, has to reach 1 mm into the part. The rest has to stand clear of the part and be big enough to see: a rib between two walls fills most of the corner between them.
"at" may be a list, for several of the same: "at":[[-20,0,5],[20,0,5]].
When the step it sits on or cuts into has a "group", give the new step the same "group". If it has none, leave "group" out: the id of a step is not a group. Steps with "off":true are hidden: leave them alone.

Speech is machine-transcribed, so read through slips: "whole" may be hole, "for em em" is 4 mm.`;

// For every task that may meet the inside of a body for the first time.
const OPENED = 'When a picture, their words or your notes show that a body is open or empty inside and its step is still solid, send that body\'s own step again first, with the same id, everything else it had, and "hollow" open on the side you look into. Never cut pockets into a solid body to make it look hollow. Then {"remove"} the pockets and ribs that were only there to imitate the inside, and send the ribs you really see again so that they stand within the new space, from wall to wall.';

// For every task that adds details to bodies that may have the wrong shape.
const MISFIT = 'When a detail does not fit its body because the body has the wrong shape, do not patch it: send that body\'s own step again, with the same id and the right outline, wall or curve, and {"remove"} the steps that only made up for the wrong body. Add a new step only for something that really is a separate feature.';

// For every task whose pictures may show that what was one moving piece is two.
const APART = 'When a picture shows two pieces of one group apart, make them two groups, each with its own {"joint"} line (see STEPS). Pieces that only touch or overlap are not apart.';

// For every task that compares the model with a part in someone's hand.
const HELD = 'If a moving piece is held at another angle than its joint, send the {"joint"} line with the new "now"';

// For every task that gets photos to name the sides of.
const SIDES = 'If the part cannot be seen in some of the photos, list their numbers in an {"empty"} line. For every photo that shows the part, say which side it shows in a {"seen"} line right after {"say"}. When a moving piece stands open, a view into the part is the inside, whichever way the opening points, so neither the top nor the bottom.';

// For every task that acts on new words. In "words" it stands right beside the rule that naming a feature asks for it.
const APP_LIST = APP_DOES.map(([does, words]) => `${does}: "${words}"`).join('; ');
const ABOUT_APP = 'Wishes and remarks about the app, the camera, the screen, the recording or the light they work in are not about the part, also when they name a thing that could be modelled: "we need some sort of like ring light feature or something", "the slider is slow", "you can kind of see the light", "it should save faster". For those send only a short {"say"}, and no step, size, joint, {"remove"}, {"rename"} or {"note"}. The page does these by itself, when told in these words: ' + APP_LIST + '. When they want something on that list, {"say"} gives the exact words, with the name of their own piece or part in them: Say "save it as an STL". Never say that you did it, or that it is noted. When they ask for something the app cannot do, such as sending an email, {"say"} says so plainly. When you are not sure whether it can, {"say"} sends them to "what can I say". Only a wish for something new or better in the app is noted as a wish, and {"say"} tells them that. When one sentence holds both, act only on the half about the part. These are about the part: "add a ring around the hole", "make the slider longer" when the part has a slider, "there is a light in it" when it is a lamp. When in doubt, go by whether the thing they name, or the place where they want it, is on the part in the pictures or in the list of steps.';

// Stands with the frames of a movement that nobody said anything about.
export const UNSAID_MOVEMENT = 'A MOVEMENT picture, shown without a word: the frames of one movement in order, from left to right and then the row below, each under its number and its time from the first one. Send a {"joint"} line for it only when one piece clearly moves against the rest. When the whole thing was only turned or carried, or only a hand moved, change nothing because of it.';

// Only for requests that carry a movement. How to read its frames and write a tie is in the guide.
const LINKED = `WHEN ONE PIECE MOVES ANOTHER. See in the frames of the MOVEMENT picture whether a second piece moves because the first one does: both move between the same frames, and a pin, a slot, teeth or a push joins them. Then send the {"joint"} of each piece that moves and the {"tie"} between them, as under PIECES THAT MOVE EACH OTHER, after putting the steps of each in a group of its own. A piece in between that carries the movement on is one of them. The piece that the person moves gets "min" and "max" as far as they moved it; the ones that follow get wide limits. "now" is for each the pose in the last frame, counted from the pose the pieces are modelled in. Pieces that keep the same place and angle to each other in all frames move as one: keep them in one group with one joint. When one moves while the other stands still, and the other only after it, nothing ties them: send their joints and no {"tie"}.`;

// How a first sketch is sent. Only without a size of theirs does the body go first: working it out from one takes longer than the lines before it.
const SKETCH_LINES = ' Lines: {"say"}, {"rename"}, the params, the steps, nothing else.';
const BODY_FIRST = ' The order of the lines is another one here than under HOW YOU ANSWER, as they see nothing until the first step arrives. The very first line is the step of the main body: one plain block or cylinder, never an outline of points, with plain numbers for its sizes. Then come {"say"}, {"rename"}, the params and the other steps, nothing else. Every line is valid JSON, so a sum in a step stands in quotes: "width - 4".';
const sketchLines = (now) => (now.sized ? SKETCH_LINES : BODY_FIRST);

// Those that are functions are made for the moment, see momentOf(): every rule is something to think about before the first word.
export const TASKS = {
  rough: (now) => 'They have just begun and are watching an empty screen. Answer at once, without working anything out: a stand-in made of one to three plain blocks or cylinders, about the right size and place, with up to four guessed sizes. It is replaced in a moment, so do not measure, compare or plan. If they named a hole, put it in roughly too. ' + ABOUT_APP + sketchLines(now) + ' If no part is in view and they have not said what it is, send only {"say"}.',
  words: (now) => [
    'Do exactly what the NEW words ask, and answer at once, without working anything else out. Use the picture only where the words point at something in it, or a ruler has to be read.',
    now.several && 'There are several sentences, each picture says which one it goes with, and "here" or "this" means what that picture shows.',
    'Naming or pointing at a feature ("inside you got the spring", "this middle thingy right here", "those divots") asks you to model it: add it at once with guessed sizes, also when it is inside or hidden when closed. The exception is what they say about the app.',
    ABOUT_APP,
    'For words about the part, {"say"} or {"note"} alone is not enough. If the model already has it, they point because it does not look right yet: send its step again with the number, shape and place the picture shows, and leave it only where the picture does not clearly differ. Remove a step they name only when the words clearly ask for it, such as "remove", "delete" or "take that off", and nothing around them says they are showing you that feature; then do it at once. If the picture does not show it well enough, model the simplest likely form and {"ask"} for a closer look.',
    now.model && 'Compare the MODEL picture with the photo to see what differs in the piece they mean.',
    'When they only say that something is wrong, compare what was changed last, and what the picture shows, with the real part, correct the clearest difference, and if none can be seen {"ask"} which piece they mean.',
    now.movement && 'The MOVEMENT picture shows how a piece moves: find that piece and send its {"joint"} line, after moving its steps into a group if it has none (see STEPS).',
    'Send every size they give with source "said", even when the model already has that number. {"ask"} is optional here: send it only when the NEW words leave something unclear or finish what was asked. If they only chat, praise or are cut off mid-sentence, send just {"say"}.',
    `Do not check the rest of the model: that is done separately.${now.opened || now.misfit || now.posed ? ' Only this counts also when they do not mention it.' : ''}`,
    now.opened && OPENED,
    now.misfit && MISFIT,
    now.posed && `A moving piece the newest picture shows at another angle: send its {"joint"} line with the new "now". A piece that has come away from its group: ${APART}`,
  ].filter(Boolean).join(' '),
  talk: 'Do what the NEW words ask, using the pictures. If they only ask you to model it, model everything the pictures show. ' + ABOUT_APP + ' If they only chat or are cut off mid-sentence, send just {"say"} and {"ask"}.',
  fill: (now) => [
    'No new words: they are showing you the part. The current model is only a sketch, made in a second from their first words, and its outline, sizes and steps are probably wrong. Work the part out from the pictures and all they have said, as if you were starting afresh: outline from each side, proportions, every hole, slot, rib, boss and step, how the pieces meet, which of them move and the angle they are held at. Decide for every body whether it is a shell, bent sheet or solid, and send it that way at once (see SHAPE FIRST). Then send whatever turns the sketch into that, replacing or removing its steps and guessed sizes freely and adding a {"joint"} line for each piece that moves.',
    now.photo && APART,
    'Keep only the sizes they said. With no picture of a part, go by their words alone. With neither, send just {"say"}, {"empty"} and {"ask"}.',
    now.photo && SIDES,
  ].filter(Boolean).join(' '),
  look: (now) => [
    'No new words: they are showing you the part. Model what the pictures show, or bring the current model closer to them: add what this side reveals, and correct any proportion that is off.',
    now.opened && OPENED,
    now.misfit && MISFIT,
    now.held && `${HELD}; that alone is reason enough to answer.`,
    now.apart && APART,
    'If no part is in view, or nothing new is to be learned, send just {"say"} and {"ask"}, with any {"seen"} and {"empty"} lines between them.',
    now.photo && SIDES,
    'Work out which way the part was turned between the two pictures, and use that to tell left from right. When still unsure, answer with "sure":false, go on modelling, and settle it with a later picture. Never ask the person.',
  ].filter(Boolean).join(' '),
  check: (now) => [
    'They asked whether the model matches the real part.',
    now.held && `${HELD}, and do not count the angle as a difference in shape.`,
    now.apart && APART,
    `Compare the pictures with ${now.model ? 'the MODEL picture, side by side' : 'the steps and sizes of the model'}, one feature at a time: outline, holes and their positions, steps, edges.`,
    'Then take the pictures that show the part most squarely and compare at least five lengths as fractions of the longest one, photo against model, including the thinnest walls. They turn the part between pictures, so do not turn a pattern of holes only because one picture shows it from another side. Fix every difference you are sure of.',
    now.opened && OPENED,
    now.misfit && MISFIT,
    'Steps pile up during a session, so also remove every step that is not on the real part, and where several small patches sit on a body of the wrong shape, send a better body under the same id and remove the patches it makes needless. Keep every size that is "said", "ruler", "tap" or "typed" with its value, and use it in the better body too. Leave what the person hid or removed by hand as it is. In {"say"} name the biggest thing you changed, or say it matches.',
    now.photo && SIDES,
  ].filter(Boolean).join(' '),
  piece: 'Work on one piece of the part only, the one named below, and send it back whole. Its steps so far may be wrong, so work it out from its pictures and all they have said, as if you were starting afresh: the outline from each side, proportions, every hole, rib and slot, which edges are soft, and which edges bend gradually and need a smooth curve. Decide for each of its bodies whether it is a shell, bent sheet or solid, and send it that way at once (see SHAPE FIRST). ' + OPENED + ' Use the id of a step again where that step still fits, and {"remove"} those of its steps that were only patches or are not on the real piece. Give new steps the "group" this piece has, if any, and ids and size names that nothing else uses. Keep every size that is "said", "ruler", "tap" or "typed" with its value. Leave every other piece alone: do not send, move or remove its steps, change its sizes or send a {"joint"} line. The other pieces are in the list of steps only so that you can see what this one has to fit. When a picture shows this piece turned or slid, still model it in its closed position. Ask the person nothing and do not name the part: send no {"ask"} and no {"rename"}.',
  repair: 'The CAD kernel could not build some of what you just sent. Fix those steps, changing as little as possible, and keep every measured size. Send {"say"} only if the person needs to know.',
  judge: 'The photos show a real part. The last two pictures show a CAD model of it from several sides, BEFORE and AFTER a change. Which of the two looks more like the part in the photos? Judge the outline first, then the features, such as holes, slots, ribs and steps, and then the proportions. Leave out colour, light, background, hands, and the angle at which a moving piece is held. Answer with one line of JSON and nothing else: {"better":"before"}, {"better":"after"}, or {"better":"same"} when neither is clearly closer.',
};

// When there is no real part: they make something new by talking, and Claude designs it with them.
const DESIGN = `There is no real part this time. The person is making something new by talking, and you design it with them. Never ask them to show, turn or measure anything.
Sizes: keep every size they give exactly, with source "said". Choose all the others yourself, as someone who makes such things for a living would, with source "guess". Never wait for a size before you model.
Make it work: think of what it is for, what it holds, what it fastens to and how it is made, and give it what that needs, such as thickness where it is loaded, a rib or a round where it would break, holes a screw really fits through, and a way to put it together. Unless they say how it is made, take it to be printed in plastic: walls of 2 to 4 mm, and 0.2 to 0.4 mm of room between pieces that slide, turn or fit into each other. For a thing that has a standard size, such as a screw, a bearing, a rail, a phone or a motor, use that size and name it in the label.
Make what they asked for and what it needs to work, and add nothing for looks that they did not ask for.
Pieces that move against each other are groups with a {"joint"}, so that they can be seen moving.
Every joint that is to move by itself, and not by hand, has its motor in the model as a "bought" step, with its shaft on the pivot. One that a tie moves needs none of its own. Choose the motor by the load, and make the piece that holds it big enough for it.
{"ask"} is one question in at most 18 words, the one whose answer would change the design most: what it has to carry, fit or reach, or a size that you had to guess. Ask nothing that they have answered or that you can choose well yourself. When nothing is open, say in one sentence what they could change next.`;

const DESIGN_FILL = 'No new words. The current model is only a sketch, made in a second from their first words, and its shape, sizes and steps are probably wrong. Now design the thing properly from all they have said, as if you were starting afresh. Decide for every body whether it is a shell, bent sheet or solid, and send it that way at once (see SHAPE FIRST). Then send whatever turns the sketch into that, replacing or removing its steps and guessed sizes freely and adding a {"joint"} line for each piece that moves. Keep every size they said.';

const DESIGN_TASKS = {
  rough: (now) => 'They have just begun and are watching an empty screen. Answer at once, without working anything out: a stand-in made of one to three plain blocks or cylinders, with every size they gave and up to four guessed ones. It is replaced in a moment, so do not plan. ' + ABOUT_APP + sketchLines(now) + ' If they have not said yet what they want, send only {"say"} and {"ask"}.',
  fill: DESIGN_FILL,
  look: DESIGN_FILL,
  words: (now) => [
    'Do exactly what the NEW words ask, and answer at once, without working anything else out. Change what they name and what has to change with it so that the thing still works, and leave the rest alone.',
    now.model && 'The MODEL picture is what they see: use it to understand "that", "there" and "the other side".',
    ABOUT_APP,
    now.misfit && MISFIT,
    'Remove a step only when the words clearly ask for it; then do it at once. When they ask for something new, choose its sizes and place yourself. When they ask what you think or what would be better, change the model to the best answer and say in {"say"} what you did. When they only say that something is wrong, change what was changed last, and if you cannot tell what they mean, {"ask"}. Send every size they give with source "said", even when the model already has that number. {"ask"} is optional here. If they only chat, praise or are cut off mid-sentence, send just {"say"}.',
  ].filter(Boolean).join(' '),
  check: 'They asked you to check the design. Go through it as the one who has to make it and answer for it. Hold it against everything they have asked for in the whole conversation, one wish at a time; where they changed their mind, the later words count. See that each size they gave is in the model with its value, and on the feature they meant. See that the thing does its job: that it holds what it has to hold, fits what it goes on or around, can really be fastened to what it is meant for, and can be made and put together. See that walls are thick enough where it is loaded, that pieces that meet fit, that screws fit their holes and can be reached, and that pieces that move have room, move as far as they have to and do not run into each other, going by the kernel report. Work this out from the sizes and steps too, as a picture does not show a small gap. Look for anything that is loose, floats, sticks out where it should not or is left over from an earlier idea, in the list of steps and in the MODEL picture when there is one. Fix only what is clearly wrong, changing as little as possible, and leave alone what is merely a matter of taste. Add nothing for looks. ' + MISFIT + ' Change nothing they chose. Keep every size that is "said", "tap" or "typed" with its value, and leave what the person hid or removed by hand as it is. When a size they gave does not go with a guessed one, adjust the guess. When something they chose is itself the trouble, leave it and name it in {"ask"}. In {"say"} name in one sentence the biggest thing you changed, or say that it does what they asked for and the design holds up.',
};

const CAN_BE_HOLLOW = ['extrude', 'cylinder', 'revolve', 'loft', 'sphere', 'sweep'];
export const OF_AN_INSIDE = /\b(inside|insides|inner|interior|hollow|hollowed|open|opens|opened|opening|empty)\b/i;
const isMovement = (picture) => picture.startsWith('A MOVEMENT picture');
const isModel = (picture) => picture.startsWith('MODEL:');

// A number in digits or words, or a unit, as in "an inch thick". "One" alone is mostly no number: "model this one".
const A_NUMBER = new RegExp(`[\\d½¼¾⅛⅜⅝⅞]|\\b(?:${[
  'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', '(?:thir|four|fif|six|seven|eigh|nine)teen',
  '(?:twen|thir|for|fif|six|seven|eigh|nine)ty', 'hundred', 'thousand', 'dozen', 'half', 'quarters?', 'thirds?', 'eighths?', 'sixteenths?',
  'mm', 'cm', '(?:milli|centi)?met(?:er|re)s?', 'inch(?:es)?', 'foot', 'feet', 'one (?:mil|point|by)',
].join('|')})\\b`, 'i');

// Which rules a request needs, from what goes along and what the part is made of.
function momentOf({ part, said, earlier, pictures }) {
  const steps = part.features.filter((f) => !f.off);
  const bodies = steps.filter((f) => CAN_BE_HOLLOW.includes(f.type) && (f.op ?? 'add') === 'add');
  const sameGroup = (a, b) => (a.group || '') === (b.group || '');
  const photo = pictures.some((p) => !isModel(p));
  const solid = bodies.some((f) => !f.hollow && !steps.some((x) => x.type === 'shell' && sameGroup(x, f)));
  const moving = part.joints?.length > 0 || new Set(steps.map((f) => f.group || '')).size > 1;
  const pieces = steps.filter((f) => isBody(f) || f.type === 'spring');
  const movement = pictures.some(isMovement);
  const held = moving || movement;
  return {
    photo,
    several: said.length > 1,
    sized: [...earlier, ...said].some((text) => A_NUMBER.test(text)),
    model: pictures.some(isModel),
    movement,
    opened: solid && (photo || said.some((text) => OF_AN_INSIDE.test(text))),
    misfit: bodies.some((f) => steps.slice(steps.indexOf(f) + 1).some((x) => sameGroup(x, f))),
    posed: moving && photo,
    held,
    apart: held || (photo && pieces.some((f, i) => pieces.slice(i + 1).some((x) => sameGroup(x, f)))), // one moving piece may turn out to be two
  };
}

function sizesTable(part, report) {
  const rows = Object.entries(part.params);
  if (!rows.length) return 'none yet';
  const longest = longestSide(report);
  const fraction = (p) => (longest > 0 && Object.hasOwn(MM, p.unit) ? ` (${+(toBase(p.value, p.unit) / longest).toFixed(3)} of the longest)` : '');
  return rows
    .map(([name, p]) => `${name} = ${+p.value.toFixed(4)} ${p.unit}${fraction(p)} (${p.source}) "${p.label}"${p.conflict ? ` [ruler in a picture read ${formatSize(p.conflict.value, p.conflict.unit)}]` : ''}`)
    .join('\n');
}

function stepsList(part) {
  if (!part.features.length) return 'none yet';
  return part.features.map((f) => JSON.stringify(f)).join('\n');
}

const MAY_HAVE_BEEN = 'Where a line says what a sentence may also have been, the speech recognition was unsure: go by the version that fits the part and what was said before.';

// The new sentences, each with what else the speech recognition may have heard.
function newWords(fresh) {
  const lines = fresh.flatMap(({ text, others }) => (others?.length ? [text, `may also have been: ${others.map((t) => `"${t}"`).join(' / ')}`] : [text]));
  return [...lines, ...(lines.length > fresh.length ? [MAY_HAVE_BEEN] : [])].join('\n');
}

// What each new sentence points at, when they had just clicked on a step of the model.
function clickedText(part, fresh) {
  return fresh.map((t) => {
    const f = t.clicked && part.features.find(({ id }) => id === t.clicked);
    if (!f) return '';
    const sizes = [...paramsUsed(f, part)].map((name) => `${name} = ${formatSize(part.params[name].value, part.params[name].unit)} "${part.params[name].label}"`);
    return `The person has just clicked on the step "${f.id}"${f.label ? ` ("${f.label}")` : ''} in the model${sizes.length ? `, with the sizes ${sizes.join(', ')}` : ''}. That step is what they point at in "${t.text}".`;
  }).filter(Boolean).join('\n');
}

const BODIES = ['extrude', 'cylinder', 'revolve', 'loft'];

// The one piece to redo: `steps` are the ids it is made of now, `shared` the names of the sizes where it meets others.
function pieceText({ name, steps, shared }) {
  return [
    `The piece to work on: ${name}`,
    `Its steps now: ${steps.join(', ') || 'none yet'}`,
    shared.length ? `Shared sizes, where it meets other pieces: ${shared.join(', ')}. Use them by name in its steps wherever it meets another piece, never as plain numbers, and do not change or remove them. If one looks wrong in the pictures, say so in a {"note"}.` : '',
  ].filter(Boolean).join('\n');
}

// Bodies that later steps cut into while they are still solid: pockets may be
// standing in for an inside that "hollow" would make.
function solidText(part, task, piece) {
  if (task === 'rough' || task === 'repair') return '';
  const cuts = (f) => ['hole', 'pocket'].includes(f.type) || f.op === 'cut';
  const steps = part.features.filter((f) => !f.off);
  const solid = steps.filter((f, i) => BODIES.includes(f.type)
    && (f.op ?? 'add') === 'add' && !f.hollow
    && steps.slice(i + 1).some((x) => cuts(x) && x.group === f.group)
    && !steps.some((x) => x.type === 'shell' && x.group === f.group)
    && (task !== 'piece' || piece.steps.includes(f.id)));
  if (!solid.length) return '';
  return `Still solid, in a piece that other steps cut into: ${solid.map((f) => f.id).join(', ')}. That is fine for a body that really is solid; one whose inside is open in a picture or in your notes needs "hollow" on its own step instead of cuts.`;
}

const MANY = 6; // steps on one body before Claude is asked about its shape
const NO_PATCH = ['fillet', 'chamfer', 'shell', 'spring'];

// Many steps on one body may be making up for its wrong shape. The first solid
// of a piece counts as its body, since the steps do not say which one they sit on.
function patchedText(part, task, piece) {
  if (task === 'rough' || task === 'repair') return '';
  const steps = part.features.filter((f) => !f.off && (task !== 'piece' || piece.steps.includes(f.id)));
  const bodies = steps.filter((f) => BODIES.includes(f.type) && (f.op ?? 'add') === 'add')
    .filter((f, i, all) => all.findIndex((x) => x.group === f.group) === i);
  const lines = bodies.flatMap((body) => {
    const later = steps.slice(steps.indexOf(body) + 1).filter((f) => f.group === body.group && !NO_PATCH.includes(f.type));
    return later.length >= MANY ? `- ${body.id}: ${later.map((f) => f.id).join(', ')}` : [];
  });
  if (!lines.length) return '';
  return `Bodies with many steps after them in the same piece:\n${lines.join('\n')}\nDo some of these steps only make up for a body of the wrong shape, so that the body itself should be sent again in a better one? Real holes, ribs and other separate features are fine as they are.`;
}

function jointsList(part) {
  if (!part.joints?.length) return '';
  // A hidden step still counts: showing it again needs the joint.
  const empty = (j) => !part.features.some((f) => f.group === j.group);
  return [
    `Joints, "now" being the angle, or for a slide the mm, each stands at:\n${part.joints.map((j) => `${JSON.stringify(asWritten(j))}${empty(j) ? ' (nothing is in its group now)' : ''}`).join('\n')}`,
    part.ties?.length ? `Ties, which make pieces move each other:\n${part.ties.map((t) => JSON.stringify(t)).join('\n')}` : '',
    part.motion ? `Motion, the order in which they move:\n${JSON.stringify(part.motion)}` : '',
  ].filter(Boolean).join('\n');
}

// What the kernel measured, so Claude can see the effect of its own steps.
function reportText(report) {
  if (!report) return 'nothing built yet';
  if (report.empty) return `nothing solid yet\n${problemText(report)}`;
  const [a, b] = report.box;
  const n = (v) => +v.toFixed(2);
  return `x ${n(a[0])} to ${n(b[0])}, y ${n(a[1])} to ${n(b[1])}, z ${n(a[2])} to ${n(b[2])} mm; volume ${n(report.volume / 1000)} cm3\n${beltText(report)}${problemText(report)}`;
}

// Belts are bought by length: a toothed one by the length along its middle, and many others by the inside.
const beltText = ({ belts = [] }) => belts.map(({ id, length, inside }) => `the belt in "${id}" is ${+length.toFixed(2)} mm long along the middle of its thickness and ${+inside.toFixed(2)} mm along its inside\n`).join('');

// What to do about pieces that run into each other. A limit the person gave is not Claude's to change.
function wayOut({ meets, stop }) {
  if (!meets) return '';
  if (!stop) return '. Mend the shape or the pivot, not the limit';
  return `. If you guessed the "${stop.end}" of this joint and the real thing stops there, set it to ${stop.at}. If the person gave that limit, it stays`;
}

function problemText(report) {
  if (!report.problems?.length) return 'every step built';
  return report.problems.map((p) => `${p.level}${p.id ? ` in "${p.id}"` : ''}: ${p.text}${wayOut(p)}`).join('\n');
}

const theirWords = (talk) => talk.filter((t) => t.who !== 'claude' && t.who !== 'undo').map((t) => t.text);

// Too much to take in for a first stand-in, and no help in mending a step.
function mechanismText(part, talk, task) {
  if (task === 'rough' || task === 'repair') return '';
  const found = findMechanisms(part.name, theirWords(talk).join('\n'));
  if (!found.length) return '';
  return `---- HOW SUCH THINGS ARE USUALLY MADE ----

This is how such things are usually made, not what this one looks like. Use it to work out the inside and what is hidden. The pictures and their words always win: leave out anything the pictures contradict. Sizes taken from it are guesses. Fractions are of the longest outside length of the thing under that heading.

${found.map(({ name, about }) => `-- ${name} --\n${about}`).join('\n\n')}`;
}

// Words for things that move and for moving them. A needless match costs a few seconds and a missed one the hinge, so
// only what is mostly said of plain parts is left out: "an opening", "close to the edge", "move the hole".
const MOVES = new RegExp(`\\b(?:${[
  'open(?:s|ed)?', 'clos(?:es|ed|ing)', 'close(?! to\\b)', 'shuts?', 'hing(?:e|es|ed|ing)', 'pivot\\w*', 'swivel\\w*', 'joint(?:s|ed)?',
  'turn(?:s|ed|ing)?', 'rotat\\w+', 'spin(?:s|ning)?', 'swing(?:s|ing)?', 'roll(?:s|ing|ers?)?', 'tilt(?:s|ing)?', 'flip(?:s|ped|ping)?',
  '(?:un)?fold(?:s|ing|able)?', 'slid(?:e|es|er|ers|ing)', 'retract\\w*', 'telescop\\w+', 'lift(?:s|ed|ing)?', 'pull(?:s|ed|ing)?', 'push(?:es|ed|ing)?',
  'squeez\\w+', 'unscrew\\w*', 'move(?! (?:the|that|this|those|these|it|them|both|all|each|a|an)\\b)', 'moves', 'moving', 'mov(?:e)?able', 'movements?', 'motion', 'mechanisms?',
  'comes? (?:off|out|apart)', 'takes? (?:it )?(?:off|apart)', 'lids?', 'cap(?! screw)', 'drawers?', 'doors?', 'flaps?', 'hatch(?:es)?', 'latch(?:es)?', 'buttons?', 'levers?', 'cranks?',
  'gear(?:s|ed|ing)?', 'cogs?', 'racks?', 'pulleys?', 'pistons?', 'wheels?', 'axles?', 'cams?', 'ratchets?', 'link(?:s|ages?)', 'plungers?',
].join('|')})\\b`, 'i');

const SIDES_SHOWN = ['fill', 'look', 'check', 'piece'];

// Whether anything about the part, the words or the pictures says that a piece of it can move.
function canMove({ part, talk, unfinished, pictures, task }) {
  if (task === 'rough') return false; // it may send no joints
  const said = [...theirWords(talk), ...unfinished].join('\n');
  return Boolean(part.joints?.length || part.ties?.length || part.motion)
    || new Set(part.features.map((f) => f.group)).size > 1
    || pictures.some(isMovement)
    || MOVES.test(said)
    || Boolean(findMechanism(part.name, said))
    || (SIDES_SHOWN.includes(task) && pictures.some(saysOpen));
}

const plainAsk = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// A repeated ask is one line, where it was last asked, so the last line is always the latest.
function asksText(asks, lastAsk) {
  const merged = new Map();
  for (const text of asks) {
    const key = plainAsk(text);
    const count = (merged.get(key)?.count ?? 0) + 1;
    merged.delete(key);
    merged.set(key, { text, count });
  }
  const lines = [...merged.values()].map(({ text, count }) => `- ${text}${count > 1 ? ` (${count} times)` : ''}`);
  return [
    lines.length ? `You have already asked, oldest first:\n${lines.join('\n')}` : '',
    // The page asks for the next size by itself, and a bare number may be the answer to that.
    lastAsk && plainAsk(lastAsk) !== plainAsk(asks.at(-1) ?? '') ? `The page itself now asks them: ${lastAsk}` : '',
  ].filter(Boolean).join('\n\n');
}

const NAMED = 6; // more names than this say little

// What Claude is told once they have undone something: the names each undone change touched.
export function tookBackText(changes) {
  let left = NAMED;
  let others = '';
  const shown = ['steps', 'joints', 'ties', 'motions', 'sizes'].flatMap((kind) => {
    const names = [...new Set(changes.flatMap((c) => c[kind] ?? []))];
    const some = names.slice(0, left);
    left -= some.length;
    if (some.length < names.length) others = ' and others';
    return some.length ? `${kind}: ${some.join(', ')}` : [];
  }).join('; ');
  const many = changes.length > 1;
  return `I took back the last ${many ? `${changes.length} changes` : 'change'} (${shown}${others}). Do not make ${many ? 'them' : 'it'} again unless I ask.`;
}

const SENTENCES = 60; // how many of their own sentences Claude is reminded of
const REPLIES = 4; // and of its own lines
const EARLIER = 6000; // characters, for all of that together

// A bare "Okay" counts only right after Claude spoke, when it may be an answer.
const tellsSomething = (t, i, talk) => t.who !== 'claude' && (!onlyFiller(t.text) || talk[i - 1]?.who === 'claude');

function earlierText(talk) {
  const theirs = talk.filter((t, i) => !t.fresh && tellsSomething(t, i, talk)).slice(-SENTENCES);
  const own = talk.filter((t) => !t.fresh && t.who === 'claude').slice(-REPLIES);
  const sent = new Set([...theirs, ...own]);
  const lines = talk.filter((t) => sent.has(t)).map((t) => `${t.who === 'claude' ? 'You' : 'Person'}: ${t.text}`);
  const block = () => `Earlier:\n${lines.join('\n')}`;
  while (lines.length && block().length > EARLIER) lines.shift();
  return lines.length ? block() : '';
}

// The end of the talk that still holds every sentence above and all that wait for an answer, with the line before the first to tell an answer from filler.
export function talkToKeep(talk) {
  const theirs = talk.flatMap((t, i) => (tellsSomething(t, i, talk) ? [i] : []));
  const waiting = talk.findIndex((t) => t.fresh);
  const first = Math.min(theirs.at(-SENTENCES) ?? 0, waiting < 0 ? Infinity : waiting);
  return talk.slice(Math.max(0, first - 1));
}

const LAST_SAID = 4; // sentences that come with a quick request

// The box is all of the report that helps to put a stand-in in its place.
function quickPrompt({ part, talk, report, units, real, standIn = 'new_1' }) {
  const before = talk.filter((t) => !t.fresh && t.who !== 'claude').slice(-LAST_SAID);
  const n = (v) => +v.toFixed(1);
  const [a, b] = report?.box ?? [];
  return [
    QUICK_GUIDE,
    '---- THE PART SO FAR ----',
    `Name: ${part.name}`,
    `Sizes:\n${sizesTable(part, null)}`,
    `Steps, in order:\n${stepsList(part)}`,
    jointsList(part),
    a ? `It reaches from ${JSON.stringify(a.map(n))} to ${JSON.stringify(b.map(n))}.` : '',
    '---- NOW ----',
    real ? 'They have the real part in front of them.' : 'There is no real part: they are making it up as they talk.',
    before.length ? `Said before, and answered already:\n${before.map((t) => t.text).join('\n')}` : '',
    `NEW words, which may finish the sentence before them:\n${newWords(talk.filter((t) => t.fresh))}`,
    clickedText(part, talk.filter((t) => t.fresh)),
    `A bare number is in ${units === 'in' ? 'inches' : 'millimetres'}.`,
    `The id of a new step is "${standIn}", and of a second and third "${standIn}_2" and "${standIn}_3". Use no other new id.`,
    'Reply with JSON lines only.',
  ].filter(Boolean).join('\n\n');
}

function jointsInText(ids) {
  if (!ids.length) return '';
  return `The joint ${ids.map((id) => `"${id}"`).join(' and ')} is a quick guess at how a piece moves, made from the NEW words. Send the right joint for that group whole, under any id: a guess that gets no joint of yours is taken out.`;
}

function standInText(ids) {
  if (!ids.length) return '';
  if (ids.length === 1) return `A quick stand-in for what the NEW words add may already be in the model, with the id "${ids[0]}". Use that id for the main new step, give the step a "label" that names it, and send it whole: a stand-in that you do not send again is taken out. The same goes for each of its further steps, which have "_2" or "_3" after that id.`;
  return `Quick stand-ins for what the NEW words add may already be in the model, with the ids ${ids.map((id) => `"${id}"`).join(', ')}, each for other words. Use the id of each for the main new step that takes its place, give the step a "label" that names it, and send it whole: a stand-in that you do not send again is taken out. The same goes for each of its further steps, which have "_2" or "_3" after that id.`;
}

// `others` are sentences that other questions work on at this moment, each with the ids of its stand-ins.
function othersText(others) {
  if (!others.length) return '';
  const lines = others.map(({ text, ids = [] }) => `- ${text}${ids.length ? ` (stand-ins: ${ids.map((id) => `"${id}"`).join(', ')})` : ''}`);
  const standIns = others.some(({ ids }) => ids?.length) ? ' Do not touch the steps named as their stand-ins: those are replaced there.' : '';
  return `Being worked out separately at this moment:\n${lines.join('\n')}\nMake, change or remove nothing for these sentences, also when a picture shows what they are about.${standIns} They are here only to help you understand the NEW words, if there are any, such as what "it" means.`;
}

export function buildPrompt({ part, talk = [], others = [], unfinished = [], pictures = [], report = null, rebuilding = false, task = 'talk', lastAsk = '', asks = [], units = 'mm', piece = null, real = true, standIn, standInJoints = [] }) {
  const pictureList = pictures.map((p, i) => `${i + 1}. ${p}`).join('\n');
  if (task === 'judge') return [TASKS.judge, `The part: ${part.name}`, `The pictures:\n${pictureList}`].join('\n\n'); // nothing is modelled, so no guide
  if (task === 'quick') return quickPrompt({ part, talk, report, units, real, standIn });
  const old = earlierText(talk);
  const fresh = talk.filter((t) => t.fresh);
  const orders = (!real && DESIGN_TASKS[task]) || TASKS[task];
  return [
    real ? GUIDE : WORDS_GUIDE,
    real ? '' : `---- MADE FROM WORDS ALONE ----\n${DESIGN}`,
    '---- THE PART SO FAR ----',
    `Name: ${part.name}`,
    `Sizes:\n${sizesTable(part, report)}`,
    part.features.some((f) => f.off) ? 'The person hid the steps marked "off":true. They must stay hidden. Only if the person asks to see one again, send it with "off":false.' : '',
    `Steps, in order:\n${stepsList(part)}`,
    solidText(part, task, piece),
    patchedText(part, task, piece),
    jointsList(part),
    `Your notes:\n${part.notes.length ? part.notes.map((n) => `- ${n}`).join('\n') : 'none yet'}`,
    `Kernel report${rebuilding ? ' (from before the latest changes, which are still being built)' : ''}: ${reportText(report)}`,
    canMove({ part, talk, unfinished, pictures, task }) ? (real ? MOVING : WORDS_MOVING) : '',
    '---- THE CONVERSATION ----',
    old || 'This is the start.',
    othersText(others),
    asksText(asks, lastAsk),
    fresh.length && unfinished.length ? `They had just said this and nothing was changed for it. The new words may finish that sentence, so read them together:\n${unfinished.join('\n')}` : '',
    fresh.length ? `NEW words:\n${newWords(fresh)}` : '',
    clickedText(part, fresh),
    `If they say a bare number without a unit, they mean ${units === 'in' ? 'inches' : 'millimetres'} unless ${real ? 'the ruler or ' : ''}the size of the part says otherwise.`,
    mechanismText(part, talk, task),
    '---- PICTURES ----',
    pictureList || (real ? 'No pictures this time. Go by the words.' : 'None.'),
    '---- NOW ----',
    typeof orders === 'function' ? orders(momentOf({ part, said: [...(fresh.length ? unfinished : []), ...fresh.map((t) => t.text)], earlier: theirWords(talk.filter((t) => !t.fresh)), pictures })) : orders,
    pictures.some(isMovement) ? LINKED : '',
    task === 'piece' ? pieceText(piece) : '',
    task === 'words' ? standInText([standIn ?? []].flat()) : '',
    task === 'words' ? jointsInText(standInJoints) : '',
    'Reply with JSON lines only.',
  ].filter(Boolean).join('\n\n');
}
