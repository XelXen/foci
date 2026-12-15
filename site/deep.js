/* foci · The Deep, bundled from ui/src/deep and config/reef.toml by scripts/build-site.mjs. Do not edit by hand. */
var FociDeep=(function(e){Object.defineProperty(e,Symbol.toStringTag,{value:`Module`});var t=`# The Deep (ADR 0008): the game. Read by foci-core (defaults are this file, embedded).
# Focus hatches creatures; lifetime focus hours set your depth. Pearls buy decorations only.

# Rarity weights before focus adjusts them: common, uncommon, rare, epic, legendary.
rarity_weights = [60.0, 26.0, 10.0, 3.4, 0.6]
# A hatch is guaranteed rare or better after this many hatches without one.
pity = 10
# Pearls for a new species by rarity; a duplicate pays half.
pearls = [4, 8, 20, 50, 150]
# XP per focused minute, plus up to this share again for clean focus.
xp_per_minute = 1.0
xp_quality_bonus = 0.5
# Shorter partial blocks still hatch when they reach this many minutes.
min_hatch_minutes = 15.0
# Streak shields: one earned every this many streak days, held up to max_shields.
shield_every = 7
max_shields = 2

[[zones]]
id = "shallows"
name = "Sunlit Shallows"
hours = 0.0
depth = 0
[[zones]]
id = "coral"
name = "Coral Gardens"
hours = 5.0
depth = 40
[[zones]]
id = "kelp"
name = "Kelp Forest"
hours = 20.0
depth = 120
[[zones]]
id = "twilight"
name = "Twilight Zone"
hours = 60.0
depth = 400
[[zones]]
id = "midnight"
name = "Midnight Zone"
hours = 150.0
depth = 1200
[[zones]]
id = "abyss"
name = "The Abyss"
hours = 400.0
depth = 4000
[[zones]]
id = "trench"
name = "The Trench"
hours = 1000.0
depth = 10900

# Species. kind drives the renderer; colors are [body, accent]; glow for the deep.
[[species]]
id = "ember-clown"
name = "Ember Clown"
zone = "shallows"
rarity = "common"
kind = "fish"
colors = ["#FF7A3D", "#FFF4E8"]
blurb = "Lives in the first minutes of every good block."
[[species]]
id = "glass-minnow"
name = "Glass Minnows"
zone = "shallows"
rarity = "common"
kind = "school"
colors = ["#BFEFFF", "#4FD1E8"]
blurb = "Small, quick, always together. Like a good habit."
[[species]]
id = "sand-crab"
name = "Sand Crab"
zone = "shallows"
rarity = "common"
kind = "crab"
colors = ["#F2B880", "#E8572A"]
blurb = "Sideways, but it gets there."
[[species]]
id = "sunny-tang"
name = "Sunny Tang"
zone = "shallows"
rarity = "uncommon"
kind = "fish"
colors = ["#FFD23F", "#3DA9FC"]
blurb = "Bright enough to make a Monday feel like a Friday."
[[species]]
id = "bubble-puffer"
name = "Bubble Puffer"
zone = "shallows"
rarity = "rare"
kind = "puffer"
colors = ["#F7E3A1", "#8A6A2F"]
blurb = "Puffs up when you drift. Settles when you're back."
[[species]]
id = "blush-seahorse"
name = "Blush Seahorse"
zone = "shallows"
rarity = "epic"
kind = "seahorse"
colors = ["#FF9EC7", "#FFE1EE"]
blurb = "Holds on with its tail. Holds on to the task."

[[species]]
id = "coral-damsel"
name = "Coral Damsel"
zone = "coral"
rarity = "common"
kind = "fish"
colors = ["#3D7BFF", "#FFD23F"]
blurb = "Guards its corner of the reef with total commitment."
[[species]]
id = "sea-star"
name = "Sea Star"
zone = "coral"
rarity = "common"
kind = "star"
colors = ["#FF6B6B", "#FFC2A8"]
blurb = "Regrows what it loses. Comebacks are its thing."
[[species]]
id = "parrotfish"
name = "Parrotfish"
zone = "coral"
rarity = "uncommon"
kind = "fish"
colors = ["#2DD4BF", "#FF7AB6"]
blurb = "Turns coral into sand, one bite at a time."
[[species]]
id = "mandarin"
name = "Mandarin Dragonet"
zone = "coral"
rarity = "rare"
kind = "fish"
colors = ["#2F7BFF", "#FF8A1F"]
blurb = "The most colourful fish in the sea, and shy about it."
[[species]]
id = "green-turtle"
name = "Green Turtle"
zone = "coral"
rarity = "epic"
kind = "turtle"
colors = ["#6FBF73", "#C9A66B"]
blurb = "Slow and steady was never a joke to it."
[[species]]
id = "golden-seahorse"
name = "Golden Seahorse"
zone = "coral"
rarity = "legendary"
kind = "seahorse"
colors = ["#FFC93D", "#FFF2B8"]
blurb = "Said to appear only to people who finish what they start."

[[species]]
id = "kelp-perch"
name = "Kelp Perch"
zone = "kelp"
rarity = "common"
kind = "fish"
colors = ["#C9A66B", "#6B8F5E"]
blurb = "Blends into the forest, gets on with its day."
[[species]]
id = "garibaldi"
name = "Garibaldi"
zone = "kelp"
rarity = "common"
kind = "fish"
colors = ["#FF8C1A", "#FFC266"]
blurb = "Bright orange and impossible to ignore."
[[species]]
id = "moon-jelly"
name = "Moon Jelly"
zone = "kelp"
rarity = "uncommon"
kind = "jelly"
colors = ["#D9E8FF", "#A8C4FF"]
blurb = "Drifts on purpose. There is a difference."
[[species]]
id = "bat-ray"
name = "Bat Ray"
zone = "kelp"
rarity = "rare"
kind = "ray"
colors = ["#5B6B7F", "#C8D2DE"]
blurb = "Glides over the sand like it has all the time in the world."
[[species]]
id = "leafy-dragon"
name = "Leafy Sea Dragon"
zone = "kelp"
rarity = "epic"
kind = "seahorse"
colors = ["#B8C93A", "#E8A33A"]
blurb = "Disguised as a plant. Deeply committed to the bit."
[[species]]
id = "giant-octopus"
name = "Giant Octopus"
zone = "kelp"
rarity = "legendary"
kind = "octopus"
colors = ["#E0564B", "#FFB199"]
blurb = "Eight arms, one thing at a time."

[[species]]
id = "lanternfish"
name = "Lanternfish"
zone = "twilight"
rarity = "common"
kind = "school"
colors = ["#7FA6C8", "#7DF9FF"]
glow = true
blurb = "Carries its own light. You will too, down here."
[[species]]
id = "hatchetfish"
name = "Hatchetfish"
zone = "twilight"
rarity = "common"
kind = "fish"
colors = ["#C8D6E5", "#89F7FE"]
glow = true
blurb = "Silver, thin, and lit from below."
[[species]]
id = "comb-jelly"
name = "Comb Jelly"
zone = "twilight"
rarity = "uncommon"
kind = "jelly"
colors = ["#E9D5FF", "#7DF9FF"]
glow = true
blurb = "Rainbows run down its sides when it moves."
[[species]]
id = "nautilus"
name = "Nautilus"
zone = "twilight"
rarity = "rare"
kind = "nautilus"
colors = ["#F5E6D3", "#B5651D"]
blurb = "Older than dinosaurs. Patient beyond measure."
[[species]]
id = "manta"
name = "Manta Ray"
zone = "twilight"
rarity = "epic"
kind = "ray"
colors = ["#2B3A55", "#E8EEF6"]
blurb = "Seven metres of calm."
[[species]]
id = "oarfish"
name = "Oarfish"
zone = "twilight"
rarity = "legendary"
kind = "eel"
colors = ["#E8EEF6", "#FF4D6D"]
glow = true
blurb = "The longest bony fish alive, and rarely seen."

[[species]]
id = "viperfish"
name = "Viperfish"
zone = "midnight"
rarity = "common"
kind = "fish"
colors = ["#2E3B4E", "#5CF2C2"]
glow = true
blurb = "Mostly teeth. Means well."
[[species]]
id = "crystal-jelly"
name = "Crystal Jelly"
zone = "midnight"
rarity = "common"
kind = "jelly"
colors = ["#BFFCF0", "#5CF2C2"]
glow = true
blurb = "Glows green when something touches it."
[[species]]
id = "anglerfish"
name = "Anglerfish"
zone = "midnight"
rarity = "uncommon"
kind = "angler"
colors = ["#3A2E39", "#FFE66D"]
glow = true
blurb = "Brings its own lamp to the dark."
[[species]]
id = "vampire-squid"
name = "Vampire Squid"
zone = "midnight"
rarity = "rare"
kind = "squid"
colors = ["#7A1F3D", "#7DF9FF"]
glow = true
blurb = "Not a vampire. Not a squid. Very good at being itself."
[[species]]
id = "sperm-whale"
name = "Sperm Whale"
zone = "midnight"
rarity = "epic"
kind = "whale"
colors = ["#4A5568", "#A0AEC0"]
blurb = "Holds its breath for ninety minutes. Respect."
[[species]]
id = "giant-squid"
name = "Giant Squid"
zone = "midnight"
rarity = "legendary"
kind = "squid"
colors = ["#C0392B", "#FFD1C1"]
glow = true
blurb = "The eye is the size of a dinner plate."

[[species]]
id = "gulper-eel"
name = "Gulper Eel"
zone = "abyss"
rarity = "common"
kind = "eel"
colors = ["#1F2633", "#FF5CA8"]
glow = true
blurb = "A mouth with a tail attached."
[[species]]
id = "dumbo-octopus"
name = "Dumbo Octopus"
zone = "abyss"
rarity = "uncommon"
kind = "octopus"
colors = ["#FFB4A2", "#FFE5D9"]
blurb = "Flaps its ears to swim. Adorable at four thousand metres."
[[species]]
id = "atolla"
name = "Atolla Jelly"
zone = "abyss"
rarity = "rare"
kind = "jelly"
colors = ["#B5172E", "#5CC8FF"]
glow = true
blurb = "Sets off a ring of blue light when it's startled."
[[species]]
id = "ghost-shark"
name = "Ghost Shark"
zone = "abyss"
rarity = "epic"
kind = "shark"
colors = ["#B8C4D6", "#EEF3FA"]
blurb = "Older than sharks, quieter than ghosts."
[[species]]
id = "leviathan"
name = "Leviathan"
zone = "abyss"
rarity = "legendary"
kind = "whale"
colors = ["#1B2A41", "#5CF2C2"]
glow = true
blurb = "Some say it is only the sum of all your hours."

[[species]]
id = "snailfish"
name = "Snailfish"
zone = "trench"
rarity = "common"
kind = "fish"
colors = ["#F1E3E6", "#FFB3C1"]
blurb = "Lives deeper than any other fish. Soft, but unstoppable."
[[species]]
id = "amphipod"
name = "Trench Amphipod"
zone = "trench"
rarity = "uncommon"
kind = "crab"
colors = ["#F4F1DE", "#E07A5F"]
blurb = "Thrives where nothing should."
[[species]]
id = "star-jelly"
name = "Star Jelly"
zone = "trench"
rarity = "rare"
kind = "jelly"
colors = ["#C3B1FF", "#FFE66D"]
glow = true
blurb = "Like a constellation that learned to swim."
[[species]]
id = "abyssal-dragon"
name = "Abyssal Dragonfish"
zone = "trench"
rarity = "epic"
kind = "eel"
colors = ["#0F1A2B", "#FF3D7F"]
glow = true
blurb = "Sees in red light that nothing else can."
[[species]]
id = "celestial-whale"
name = "Celestial Whale"
zone = "trench"
rarity = "legendary"
kind = "whale"
colors = ["#2A1B5C", "#C3B1FF"]
glow = true
blurb = "Ten thousand hours of focus, swimming."

# Decorations: pearls only, never odds or depth.
[[decor]]
id = "decor.anemone"
name = "Anemone garden"
price = 40
[[decor]]
id = "decor.lantern"
name = "Sea lanterns"
price = 60
[[decor]]
id = "decor.arch"
name = "Coral arch"
price = 90
[[decor]]
id = "decor.chest"
name = "Treasure chest"
price = 120
[[decor]]
id = "decor.wreck"
name = "Old shipwreck"
price = 220
[[decor]]
id = "decor.aurora"
name = "Aurora light"
price = 300
`;function n(e){let t={},n={zones:[],species:[],decor:[]},r=t;for(let t of e.split(/\r?\n/)){let e=t.replace(/\s+#.*$/,``).trim();if(!e||e.startsWith(`#`))continue;let a=/^\[\[(\w+)\]\]$/.exec(e);if(a){var i;r={},(n[i=a[1]??``]??(n[i]=[])).push(r);continue}let o=/^(\w+)\s*=\s*(.+)$/.exec(e);if(!o)continue;let[,s=``,c=``]=o;r[s]=JSON.parse(c.replace(/^'(.*)'$/,`"$1"`))}return{root:t,zones:n.zones??[],species:n.species??[],decor:n.decor??[]}}var r=n(t),i=r.species.map(e=>({id:String(e.id),name:String(e.name),zone:String(e.zone),rarity:e.rarity,kind:String(e.kind),colors:e.colors??[`#ffffff`,`#ffffff`],glow:e.glow===!0,blurb:String(e.blurb)})),a=r.zones.map(e=>({id:String(e.id),name:String(e.name),hours:Number(e.hours),depth:Number(e.depth)})),o=r.decor.map(e=>({id:String(e.id),name:String(e.name),price:Number(e.price)})),s=Number(r.root.pity??10);r.root.pearls;function c(e){let t=0;return a.forEach((n,r)=>{e>=n.hours&&(t=r)}),t}function l(e){let t=parseInt(e.slice(1),16),n=(t>>16&255)/255,r=(t>>8&255)/255,i=(t&255)/255,a=Math.max(n,r,i),o=Math.min(n,r,i),s=(a+o)/2;if(a===o)return[0,0,s];let c=a-o,l=s>.5?c/(2-a-o):c/(a+o);return[(a===n?(r-i)/c+(r<i?6:0):a===r?(i-n)/c+2:(n-r)/c+4)*60,l,s]}var u=(e,t,n,r=1)=>`hsla(${(e%360+360)%360},${Math.round(Math.min(1,Math.max(0,t))*100)}%,${Math.round(Math.min(1,Math.max(0,n))*100)}%,${r})`;function d(e,t){let[n,r,i]=l(e[0]??`#ffffff`),[a,o,s]=l(e[1]??e[0]??`#ffffff`),c=(t.hue-.5)*140,d=Math.min(1.3,t.saturation/.72),f=t.saturation<.12,p=n+c,m=f?.05:r*d,h=f?Math.max(.82,i):i,g=a+c,_=f?.25:o*d,v=f?.75:s;return{body:u(p,m,h),bodyDark:u(p,m,h*.62),bodyLight:u(p,m*.9,Math.min(.95,h+(1-h)*.45)),accent:u(g,_,v),accentDark:u(g,_,v*.6),glow:f?u(190,.9,.75):u(g,Math.max(.7,_),Math.max(.6,v)),h:p,s:m,l:h}}function f(e,t,n,r,i=!1){e.fillStyle=i?`rgba(220,255,250,0.95)`:`#f7fbff`,e.beginPath(),e.arc(t,n,r,0,Math.PI*2),e.fill(),e.fillStyle=`#0b0f17`,e.beginPath(),e.arc(t+r*.18,n,r*.62,0,Math.PI*2),e.fill(),e.fillStyle=`rgba(255,255,255,0.9)`,e.beginPath(),e.arc(t+r*.42,n-r*.32,r*.24,0,Math.PI*2),e.fill()}function p(e,t,n,r,i,a){if(!(t.pattern<.25)){if(e.fillStyle=i.accent,e.globalAlpha=.85,t.pattern<.5){let i=3+Math.round(t.pattern*6);for(let t=0;t<i;t++){let a=-n*.35+(t+.5)*(n*.75/i);e.fillRect(a-n*.025,-r,n*.05,r*2)}}else if(t.pattern<.75)for(let t=0;t<9;t++){let i=Math.sin(a*12.9898+t*78.233)*43758.5453,o=i-Math.floor(i),s=Math.sin(a*4.1+t*9.7)*1e3,c=s-Math.floor(s);e.beginPath(),e.arc(-n*.3+o*n*.65,(c-.5)*r*.8,n*.035,0,Math.PI*2),e.fill()}else{for(let t of[-n*.12,n*.18])e.fillRect(t-n*.07,-r,n*.14,r*2);e.fillStyle=`rgba(0,0,0,0.35)`;for(let t of[-n*.12,n*.18])e.fillRect(t-n*.085,-r,n*.018,r*2),e.fillRect(t+n*.067,-r,n*.018,r*2)}e.globalAlpha=1}}function m(e,t,n,r,i){if(t.glow<.45)return;let a=(t.glow-.45)/.55;e.save(),e.shadowColor=n.glow,e.shadowBlur=8,e.fillStyle=n.glow,r.forEach(([t,n],r)=>{e.globalAlpha=a*(.6+.4*Math.sin(i*2.4+r*1.3)),e.beginPath(),e.arc(t,n,1.4,0,Math.PI*2),e.fill()}),e.restore()}function h(e,t,n){let r=e.createLinearGradient(0,-t/2,0,t/2);return r.addColorStop(0,n.bodyDark),r.addColorStop(.45,n.body),r.addColorStop(1,n.bodyLight),r}var g=Math.PI*2;function _(e,t){let{L:n,p:r,g:i}=t;e.fillStyle=h(e,n*.5,r),e.beginPath();for(let t=0;t<10;t++){let r=t/10*g-Math.PI/2,a=t%2?n*.16:n*(.38+i.fins*.08);e.lineTo(Math.cos(r)*a,Math.sin(r)*a)}e.closePath(),e.fill(),e.fillStyle=r.accent;for(let t=0;t<5;t++){let r=t/5*g-Math.PI/2;e.beginPath(),e.arc(Math.cos(r)*n*.18,Math.sin(r)*n*.18,n*.03,0,g),e.fill()}}function v(e,t,n=!1){let{L:r,g:i,p:a,t:o}=t;e.save(),e.rotate(Math.PI),e.strokeStyle=a.body,e.lineCap=`round`;for(let t=0;t<(n?6:8);t++){let n=(t/7-.5)*r*.3;e.lineWidth=r*.05,e.beginPath(),e.moveTo(r*.05,n*.6);for(let a=1;a<=5;a++)e.lineTo(r*.05-a*r*(.08+i.tail*.05)*-1,n+Math.sin(o*3+a+t)*r*.05*a*.4);e.stroke()}e.restore(),e.fillStyle=h(e,r*.4,a),e.beginPath(),n?(e.moveTo(r*.55,0),e.quadraticCurveTo(r*.3,-r*.16,-r*.05,-r*.12),e.lineTo(-r*.05,r*.12),e.quadraticCurveTo(r*.3,r*.16,r*.55,0)):e.ellipse(r*.15,0,r*.26,r*.22,0,0,g),e.fill(),m(e,i,a,[[r*.3,0],[r*.15,-r*.08],[r*.15,r*.08],[0,0]],o),f(e,r*.02,-r*.08,r*(.04+i.eyes*.04),i.glow>.6)}function y(e,t){let{L:n,p:r,t:i}=t;e.strokeStyle=r.body,e.lineWidth=n*.035;for(let t=0;t<6;t++)e.beginPath(),e.moveTo(n*.1,(t-2.5)*n*.03),e.quadraticCurveTo(n*.3,(t-2.5)*n*.06+Math.sin(i*3+t)*2,n*.45,(t-2.5)*n*.08),e.stroke();let a=n*.3;e.fillStyle=h(e,a*2,r),e.beginPath(),e.arc(-n*.05,0,a,0,g),e.fill(),e.strokeStyle=r.accentDark,e.lineWidth=2,e.beginPath();for(let t=0;t<g*2.2;t+=.15)e.lineTo(-n*.05+Math.cos(t)*a*(1-t/(g*2.6)),Math.sin(t)*a*(1-t/(g*2.6)));e.stroke(),f(e,n*.2,-n*.04,n*.03)}function b(e,t,n){let{L:r,g:i,p:a,t:o,beat:s}=t,c=r*(n?.22:.3),l=Math.sin(o*(2+i.speed*2))*s;if(e.fillStyle=a.bodyDark,e.beginPath(),e.moveTo(-r*.4,0),e.lineTo(-r*.58,-c*(n?1.1:.4)+l*c*.3),e.lineTo(-r*.52,l*c*.2),e.lineTo(-r*.58,c*(n?.7:.4)+l*c*.3),e.closePath(),e.fill(),n&&(e.beginPath(),e.moveTo(r*.08,-c*.45),e.lineTo(-r*.06,-c*1.35),e.lineTo(-r*.14,-c*.4),e.fill()),e.save(),e.beginPath(),e.moveTo(r*.5,n?c*.1:0),e.bezierCurveTo(r*.45,-c*.75,-r*.2,-c*.6,-r*.42,-c*.06),e.lineTo(-r*.42,c*.06),e.bezierCurveTo(-r*.2,c*.6,r*.45,c*.75,r*.5,n?c*.1:0),e.fillStyle=h(e,c,a),e.fill(),e.clip(),e.fillStyle=a.bodyLight,e.globalAlpha=.7,e.fillRect(-r*.5,c*.18,r,c),e.globalAlpha=1,!n){e.strokeStyle=`rgba(0,0,0,0.18)`,e.lineWidth=1;for(let t=0;t<6;t++)e.beginPath(),e.moveTo(r*.4-t*r*.04,c*.25),e.lineTo(r*.1-t*r*.04,c*.5),e.stroke()}e.restore(),e.fillStyle=a.bodyDark,e.beginPath(),e.ellipse(r*.08,c*.35,r*.12,c*.14,.5,0,g),e.fill(),m(e,i,a,[[r*.3,c*.2],[r*.1,c*.3],[-r*.1,c*.3]],o),f(e,r*.36,-c*.05,r*.02)}function x(e,t){let{L:n,p:r,t:i}=t,a=Math.sin(i*2.2+t.seed)*.5;e.fillStyle=r.accent;for(let[t,r]of[[n*.18,-1],[n*.18,1],[-n*.2,-1],[-n*.2,1]])e.beginPath(),e.ellipse(t,r*n*.2,n*.16,n*.06,r*(.7+a),0,g),e.fill();e.beginPath(),e.ellipse(n*.4,0,n*.1,n*.08,0,0,g),e.fill(),e.fillStyle=h(e,n*.4,r),e.beginPath(),e.ellipse(0,0,n*.32,n*.24,0,0,g),e.fill(),e.strokeStyle=r.bodyDark,e.lineWidth=1.2,e.beginPath();for(let t=0;t<6;t++){let r=t/6*g;e.lineTo(Math.cos(r)*n*.14,Math.sin(r)*n*.11)}e.closePath(),e.stroke(),f(e,n*.44,-n*.03,n*.022)}var S={fish:[.48,.08],school:[.48,.07],angler:[.48,.08],puffer:[.38,.07],eel:[.52,.02],shark:[.48,.07],whale:[.48,.09],crab:[.12,-.01],seahorse:[.06,-.3],octopus:[.36,.1],squid:[.36,.1],turtle:[.56,.04],ray:[.3,.05],nautilus:[.3,.06],jelly:[.14,.04]};function C(e,t){let[n,r]=S[t.kind]??[.4,.05],{L:i}=t,a=1+(t.g.bite-.5)*.8,o=i*n,s=i*r,c=i*.24*a,l=i*.07*a;e.save(),e.fillStyle=`#3a0d14`,e.beginPath(),e.moveTo(o,s),e.quadraticCurveTo(o-c*.5,s-l*.35,o-c,s),e.quadraticCurveTo(o-c*.5,s+l*1.1,o,s),e.fill(),e.fillStyle=`#fffaf0`;let u=(t,n,r,i)=>{e.beginPath(),e.moveTo(t-r,n),e.lineTo(t,n+i),e.lineTo(t+r,n),e.closePath(),e.fill()};for(let e=0;e<4;e++){let t=(e+.5)/4,n=o-c*t,r=c/4*.42,i=s-l*.35*4*t*(1-t),a=s+l*1.1*4*t*(1-t)*.5;u(n,i,r,l*.75),e%2==0&&u(n-c/4/2,a,r*.8,-l*.5)}e.restore()}var w=Math.PI*2;function T(e,t,n){e.beginPath(),e.moveTo(t*.5,0),e.bezierCurveTo(t*.42,-n*.62,-t*.18,-n*.62,-t*.36,-n*.12),e.lineTo(-t*.36,n*.12),e.bezierCurveTo(-t*.18,n*.62,t*.42,n*.62,t*.5,0),e.closePath()}function E(e,t,n=1){let{L:r,g:i,p:a,t:o,beat:s}=t,c=r*(.38+i.fins*.16)*n,l=Math.sin(o*(6+i.speed*8))*s;e.fillStyle=a.accent,e.beginPath();let u=r*(.2+i.tail*.18);e.moveTo(-r*.32,0),e.quadraticCurveTo(-r*.4-u*.5,l*c*.25,-r*.36-u,-c*(.35+i.tail*.3)+l*c*.35),e.quadraticCurveTo(-r*.38-u*.6,l*c*.3,-r*.36-u,c*(.35+i.tail*.3)+l*c*.35),e.closePath(),e.fill(),e.fillStyle=a.accentDark,e.beginPath(),e.moveTo(r*.18,-c*.42),e.quadraticCurveTo(-r*.02,-c*(.75+i.fins*.6),-r*.2,-c*.36),e.closePath(),e.fill(),e.save(),T(e,r,c),e.fillStyle=h(e,c,a),e.fill(),e.clip(),p(e,i,r,c,a,t.seed),e.fillStyle=`rgba(255,255,255,0.18)`,e.fillRect(-r*.3,-c*.42,r*.7,c*.1),e.restore(),e.fillStyle=a.accent,e.globalAlpha=.85,e.beginPath(),e.ellipse(r*.06,c*.12,r*.09,c*.12,.6+l*.3,0,w),e.fill(),e.globalAlpha=1,m(e,i,a,[[r*.3,c*.18],[r*.12,c*.26],[-r*.06,c*.27],[-r*.22,c*.2]],o),f(e,r*.3,-c*.08,r*(.045+i.eyes*.04),i.glow>.6)}function D(e,t){let{L:n,g:r,p:i,t:a}=t,o=n*.36;e.fillStyle=i.accentDark;for(let t=0;t<14;t++){let n=t/14*w;e.beginPath(),e.moveTo(Math.cos(n-.12)*o,Math.sin(n-.12)*o),e.lineTo(Math.cos(n)*o*1.28,Math.sin(n)*o*1.28),e.lineTo(Math.cos(n+.12)*o,Math.sin(n+.12)*o),e.fill()}e.save(),e.beginPath(),e.arc(0,0,o,0,w),e.fillStyle=h(e,o*2,i),e.fill(),e.clip(),p(e,r,n,o*2,i,t.seed),e.restore(),e.fillStyle=i.accent,e.beginPath(),e.ellipse(-o*1.05,Math.sin(a*9)*2,o*.28,o*.38,0,0,w),e.fill(),f(e,o*.45,-o*.2,o*(.2+r.eyes*.1))}function O(e,t){let{L:n,g:r,p:i,t:a}=t,o=n*.32,s=1+Math.sin(a*2.2+t.seed)*.08;e.save(),e.rotate(-Math.PI/2),e.globalAlpha=.55,e.strokeStyle=i.accent,e.lineWidth=1.2;for(let t=0;t<6;t++){let n=-o*.7+t/5*o*1.4;e.beginPath(),e.moveTo(-o*.15,n*.8);for(let i=1;i<=6;i++)e.lineTo(-o*.15-i*o*(.22+r.tail*.18),n*.8+Math.sin(a*2+i*.9+t)*o*.12);e.stroke()}e.globalAlpha=.82;let c=e.createRadialGradient(o*.2,0,o*.1,0,0,o*s);c.addColorStop(0,i.bodyLight),c.addColorStop(1,i.body),e.fillStyle=c,r.glow>.45&&(e.shadowColor=i.glow,e.shadowBlur=6+r.glow*14),e.beginPath(),e.ellipse(0,0,o*.62*s,o*s,0,-Math.PI/2,Math.PI/2),e.closePath(),e.fill(),e.restore()}function ee(e,t){let{L:n,g:r,p:i,t:a}=t,o=Math.sin(a*(2+r.speed*2)+t.seed)*.25,s=n*(.55+r.fins*.25);e.strokeStyle=i.bodyDark,e.lineWidth=1.5,e.beginPath(),e.moveTo(-n*.25,0),e.quadraticCurveTo(-n*.55,Math.sin(a*3)*4,-n*(.7+r.tail*.3),0),e.stroke(),e.save();let c=s*(1+o),l=s*(1-o);e.beginPath(),e.moveTo(n*.38,0),e.quadraticCurveTo(n*.22,-c*.55,-n*.04,-c),e.quadraticCurveTo(-n*.06,-c*.4,-n*.3,-s*.08),e.lineTo(-n*.3,s*.08),e.quadraticCurveTo(-n*.06,l*.4,-n*.04,l),e.quadraticCurveTo(n*.22,l*.55,n*.38,0),e.fillStyle=h(e,s,i),e.fill(),e.clip(),p(e,r,n,s,i,t.seed),e.restore(),m(e,r,i,[[n*.1,-s*.5],[0,-s*.3],[n*.1,s*.5],[0,s*.3]],a),f(e,n*.25,-n*.06,n*.035)}function te(e,t){let{L:n,g:r,p:i,t:a}=t,o=[];for(let e=0;e<=14;e++){let t=e/14;o.push([n*.5-t*n*1.1,Math.sin(a*(3+r.speed*3)-t*5)*n*.06*t])}e.lineCap=`round`;for(let t=0;t<14;t++){let[a,s]=o[t]??[0,0],[c,l]=o[t+1]??[0,0];e.strokeStyle=t%3==0&&r.pattern>.3?i.accent:i.body,e.lineWidth=n*.11*(1-t/14*.75),e.beginPath(),e.moveTo(a,s),e.lineTo(c,l),e.stroke()}m(e,r,i,o.filter((e,t)=>t%3==1).map(([e,t])=>[e,t+n*.03]),a),f(e,n*.44,-n*.02,n*.025,r.glow>.6)}function ne(e,t){let{L:n,p:r,t:i}=t;e.save(),e.rotate(-Math.PI/2+Math.sin(i*1.4+t.seed)*.08),e.fillStyle=h(e,n*.3,r),e.beginPath(),e.ellipse(0,0,n*.3,n*.13,0,0,w),e.fill(),e.strokeStyle=r.body,e.lineWidth=n*.07,e.lineCap=`round`,e.beginPath(),e.moveTo(-n*.28,0),e.quadraticCurveTo(-n*.5,n*.15,-n*.42,n*.24),e.quadraticCurveTo(-n*.36,n*.3,-n*.3,n*.22),e.stroke(),e.beginPath(),e.ellipse(n*.32,n*.06,n*.14,n*.09,.5,0,w),e.fillStyle=r.body,e.fill(),e.fillRect(n*.38,n*.1,n*.18,n*.05),e.fillStyle=r.accent,e.beginPath(),e.ellipse(0,-n*.13,n*.1,n*(.05+.03*Math.sin(i*12)),0,0,w),e.fill(),e.restore(),f(e,-n*.04,-n*.34,n*.035)}function re(e,t){let{L:n,p:r,t:i,beat:a}=t;e.strokeStyle=r.bodyDark,e.lineWidth=n*.05,e.lineCap=`round`;for(let t of[-1,1]){for(let r=0;r<3;r++){let o=t*n*(.15+r*.1),s=Math.sin(i*10+r*2+ +(t>0))*n*.03*Math.max(.2,a);e.beginPath(),e.moveTo(o*.6,n*.05),e.lineTo(o,n*.12-s),e.lineTo(o*1.2,n*.24),e.stroke()}e.fillStyle=r.accent,e.beginPath(),e.ellipse(t*n*.42,-n*.12,n*.1,n*.07,t*.6,0,w),e.fill()}e.fillStyle=h(e,n*.3,r),e.beginPath(),e.ellipse(0,0,n*.3,n*.17,0,Math.PI,0),e.lineTo(n*.3,n*.06),e.lineTo(-n*.3,n*.06),e.fill(),f(e,-n*.08,-n*.2,n*.035),f(e,n*.08,-n*.2,n*.035)}function ie(e,t){E(e,{...t,g:{...t.g,fins:.9}});let{L:n,p:r,t:i,g:a}=t;e.strokeStyle=r.bodyDark,e.lineWidth=1.4;let o=n*.62,s=-n*.38+Math.sin(i*2)*2;e.beginPath(),e.moveTo(n*.25,-n*.18),e.quadraticCurveTo(n*.45,-n*.48,o,s),e.stroke(),e.save(),e.shadowColor=r.glow,e.shadowBlur=10+a.glow*16,e.fillStyle=r.glow,e.beginPath(),e.arc(o,s,n*.05,0,w),e.fill(),e.restore()}function ae(e,t){switch(t.kind){case`school`:return E(e,t,.8);case`puffer`:return D(e,t);case`jelly`:return O(e,t);case`ray`:return ee(e,t);case`eel`:return te(e,t);case`seahorse`:return ne(e,t);case`crab`:return re(e,t);case`star`:return _(e,t);case`octopus`:return v(e,t);case`squid`:return v(e,t,!0);case`nautilus`:return y(e,t);case`turtle`:return x(e,t);case`whale`:return b(e,t,!1);case`shark`:return b(e,t,!0);case`angler`:return ie(e,t);default:return E(e,t)}}function k(e,t){ae(e,t),(t.g.bite??0)>=.5&&C(e,t)}var A=Math.PI*2,j=[{top:`#22b8cc`,bottom:`#0b5f86`,floor:`#d6bf86`,floorDark:`#a88d58`,rays:.17,snow:8,plants:`kelp`},{top:`#1595b8`,bottom:`#0a4a74`,floor:`#c7a36f`,floorDark:`#8f7044`,rays:.13,snow:12,plants:`coral`},{top:`#0f6c7d`,bottom:`#073550`,floor:`#5c6a48`,floorDark:`#39452c`,rays:.09,snow:18,plants:`kelp`},{top:`#0c3a63`,bottom:`#061a35`,floor:`#2b3548`,floorDark:`#1a2131`,rays:.035,snow:26,plants:`none`},{top:`#08183a`,bottom:`#030915`,floor:`#161e2e`,floorDark:`#0c111b`,rays:0,snow:34,plants:`vent`},{top:`#050b1e`,bottom:`#010308`,floor:`#10141d`,floorDark:`#07090e`,rays:0,snow:40,plants:`vent`},{top:`#02050f`,bottom:`#000000`,floor:`#0b0d13`,floorDark:`#040508`,rays:0,snow:46,plants:`vent`}],M=(e,t)=>t-20-Math.sin(e*.018+1.2)*6-Math.sin(e*.051)*2.5;function N(e){let t=Math.sin(e*127.1)*43758.5453;return t-Math.floor(t)}function P(e,t,n,r){let i=e.createLinearGradient(0,0,0,n);if(i.addColorStop(0,r.top),i.addColorStop(1,r.bottom),e.fillStyle=i,e.fillRect(0,0,t,n),r.rays>0){let n=e.createLinearGradient(0,0,0,40);n.addColorStop(0,`rgba(255,255,255,${r.rays*1.4})`),n.addColorStop(1,`rgba(255,255,255,0)`),e.fillStyle=n,e.fillRect(0,0,t,40)}e.fillStyle=`rgba(0,0,0,0.16)`,e.beginPath(),e.moveTo(0,n);for(let r=0;r<=t;r+=8)e.lineTo(r,n-46-Math.sin(r*.011+.5)*18-Math.sin(r*.037)*7);e.lineTo(t,n),e.fill();let a=e.createLinearGradient(0,n-34,0,n);a.addColorStop(0,r.floor),a.addColorStop(1,r.floorDark),e.fillStyle=a,e.beginPath(),e.moveTo(0,n);for(let r=0;r<=t;r+=4)e.lineTo(r,M(r,n));e.lineTo(t,n),e.fill();for(let r=0;r<40;r++){let i=N(r+3)*t,a=M(i,n)+4+N(r+9)*14;e.fillStyle=`rgba(0,0,0,${.08+N(r)*.1})`,e.beginPath(),e.ellipse(i,a,1.5+N(r+5)*3,1+N(r+7)*1.5,0,0,A),e.fill()}}function F(e,t,n,r,i){if(!(r.rays<=0)){e.save(),e.globalCompositeOperation=`lighter`;for(let a=0;a<5;a++){let o=t*(.1+a*.22)+Math.sin(i*.15+a*1.7)*18,s=r.rays*(.5+.5*Math.sin(i*.4+a*2.1)),c=e.createLinearGradient(0,0,0,n*.85);c.addColorStop(0,`rgba(210,250,255,${s})`),c.addColorStop(1,`rgba(210,250,255,0)`),e.fillStyle=c,e.beginPath(),e.moveTo(o-10,0),e.lineTo(o+14,0),e.lineTo(o+60,n*.85),e.lineTo(o+18,n*.85),e.fill()}e.restore()}}function I(e,t,n,r,i){if(r.plants===`kelp`)for(let r=0;r<7;r++){let a=N(r+20)*t,o=50+N(r+30)*(n*.45),s=M(a,n)+4;e.strokeStyle=r%2?`rgba(46,140,80,0.85)`:`rgba(80,160,70,0.75)`,e.lineWidth=4+N(r)*3,e.lineCap=`round`,e.beginPath(),e.moveTo(a,s);for(let t=1;t<=8;t++){let n=t/8;e.lineTo(a+Math.sin(i*.8+n*3+r)*10*n,s-o*n)}e.stroke()}else if(r.plants===`coral`){let r=[`#ff7a8a`,`#ffb347`,`#c77dff`,`#ff5d73`,`#7ee0c3`];for(let a=0;a<9;a++){let o=N(a+40)*t,s=M(o,n)+3;e.strokeStyle=r[a%r.length]??`#ff7a8a`,e.lineWidth=3,e.lineCap=`round`;let c=(t,n,r,o,s)=>{if(s>3)return;let l=t+Math.cos(r)*o+Math.sin(i*.6+a)*s*.6,u=n+Math.sin(r)*o;e.beginPath(),e.moveTo(t,n),e.lineTo(l,u),e.stroke(),c(l,u,r-.45,o*.72,s+1),c(l,u,r+.45,o*.72,s+1)};c(o,s,-Math.PI/2,12+N(a)*10,0)}}else if(r.plants===`vent`)for(let r=0;r<2;r++){let a=t*(.25+r*.5),o=M(a,n)+2;e.fillStyle=`#1b2230`,e.beginPath(),e.moveTo(a-16,o),e.lineTo(a-5,o-30),e.lineTo(a+5,o-30),e.lineTo(a+16,o),e.fill(),e.fillStyle=`rgba(255,120,60,0.5)`,e.fillRect(a-4,o-31,8,2);for(let t=0;t<6;t++){let n=(i*.25+t/6)%1;e.fillStyle=`rgba(140,150,170,${.22*(1-n)})`,e.beginPath(),e.arc(a+Math.sin(n*6+t)*6*n,o-32-n*70,4+n*10,0,A),e.fill()}}}function L(e,t,n,r,i){let a=new Set(r);if(a.has(`decor.aurora`)){e.save(),e.globalCompositeOperation=`lighter`;for(let n=0;n<3;n++){e.strokeStyle=[`rgba(80,255,200,0.16)`,`rgba(120,140,255,0.14)`,`rgba(200,120,255,0.1)`][n]??``,e.lineWidth=14-n*3,e.beginPath();for(let r=0;r<=t;r+=10)e.lineTo(r,30+n*12+Math.sin(r*.02+i*.5+n)*10);e.stroke()}e.restore()}if(a.has(`decor.wreck`)){let r=t*.7,i=M(t*.7,n)+6;e.fillStyle=`rgba(20,24,32,0.75)`,e.beginPath(),e.moveTo(r-70,i),e.lineTo(r-60,i-26),e.lineTo(r+50,i-34),e.lineTo(r+70,i-8),e.lineTo(r+60,i),e.fill(),e.fillRect(r-6,i-80,4,50),e.fillRect(r-24,i-70,34,3)}if(a.has(`decor.arch`)){let r=t*.18,i=M(t*.18,n)+4;e.fillStyle=`#5b5f6b`,e.beginPath(),e.moveTo(r-34,i),e.quadraticCurveTo(r-36,i-58,r,i-60),e.quadraticCurveTo(r+36,i-58,r+34,i),e.lineTo(r+20,i),e.quadraticCurveTo(r+18,i-40,r,i-42),e.quadraticCurveTo(r-18,i-40,r-20,i),e.fill()}if(a.has(`decor.chest`)){let r=t*.42,a=M(t*.42,n)+4;e.fillStyle=`#7a4b22`,e.fillRect(r-13,a-14,26,14),e.fillStyle=`#9a6330`,e.beginPath(),e.ellipse(r,a-14,13,6,0,Math.PI,0),e.fill(),e.fillStyle=`#ffd166`,e.fillRect(r-2,a-12,4,5);for(let t=0;t<4;t++){let o=(i*.35+t/4)%1;e.strokeStyle=`rgba(255,255,255,${.5*(1-o)})`,e.lineWidth=1,e.beginPath(),e.arc(r+Math.sin(o*9+t)*4,a-20-n*.6*o,2+o*2,0,A),e.stroke()}}if(a.has(`decor.anemone`)){let r=t*.86,a=M(t*.86,n)+4;e.strokeStyle=`#ff7aa8`,e.lineWidth=3,e.lineCap=`round`;for(let t=0;t<11;t++){let n=-Math.PI/2+(t-5)*.2,o=18+t%3*4;e.beginPath(),e.moveTo(r,a-4),e.quadraticCurveTo(r+Math.cos(n)*o*.6,a-4+Math.sin(n)*o*.6,r+Math.cos(n)*o+Math.sin(i*1.3+t)*3,a-4+Math.sin(n)*o),e.stroke()}e.fillStyle=`#d94f84`,e.beginPath(),e.ellipse(r,a-3,9,5,0,0,A),e.fill()}if(a.has(`decor.lantern`)){let r=t*.58,a=M(t*.58,n)+2;e.fillStyle=`#39404d`,e.fillRect(r-1.5,a-44,3,44),e.save(),e.shadowColor=`#ffd27a`,e.shadowBlur=18+Math.sin(i*2)*4,e.fillStyle=`#ffe2a0`,e.beginPath(),e.ellipse(r,a-50,6,8,0,0,A),e.fill(),e.restore();let o=e.createRadialGradient(r,a-50,2,r,a-50,60);o.addColorStop(0,`rgba(255,210,122,0.22)`),o.addColorStop(1,`rgba(255,210,122,0)`),e.fillStyle=o,e.fillRect(r-60,a-110,120,120)}}function R(e,t,n){let r=[];for(let i=0;i<n.snow;i++)r.push({x:N(i+1)*e,y:N(i+2)*t,r:.6+N(i+3)*1.4,v:3+N(i+4)*6,ph:N(i+5)*A,bubble:!1});for(let n=0;n<6;n++)r.push({x:N(n+70)*e,y:N(n+80)*t,r:1.5+N(n+90)*2.5,v:-(14+N(n)*16),ph:N(n+6)*A,bubble:!0});return r}function z(e,t,n,r,i){for(let a of t){a.y+=a.v*r,a.y>n&&(a.y=-4),a.y<-6&&(a.y=n-20);let t=a.x+Math.sin(i*.6+a.ph)*4;a.bubble?(e.strokeStyle=`rgba(255,255,255,0.45)`,e.lineWidth=.8,e.beginPath(),e.arc(t,a.y,a.r,0,A),e.stroke()):(e.fillStyle=`rgba(220,235,255,0.35)`,e.beginPath(),e.arc(t,a.y,a.r,0,A),e.fill())}}function B(e,t,n,r,i){if(r<.05)return;let a=Math.min(.6,r*.62);e.fillStyle=`rgba(70,60,40,${a*.55})`,e.fillRect(0,0,t,n);for(let r=0;r<6;r++){let o=(r/5*t+i*6*(r%2?1:-1))%(t+120)-60,s=e.createRadialGradient(o,n*(.3+r%3*.22),4,o,n*(.3+r%3*.22),90);s.addColorStop(0,`rgba(110,95,60,${a*.5})`),s.addColorStop(1,`rgba(110,95,60,0)`),e.fillStyle=s,e.fillRect(0,0,t,n)}}function V(e){"@babel/helpers - typeof";return V=typeof Symbol==`function`&&typeof Symbol.iterator==`symbol`?function(e){return typeof e}:function(e){return e&&typeof Symbol==`function`&&e.constructor===Symbol&&e!==Symbol.prototype?`symbol`:typeof e},V(e)}function oe(e,t){if(V(e)!=`object`||!e)return e;var n;if(typeof Symbol<`u`&&(n=e[Symbol.toPrimitive])!==void 0){var r=n.call(e,t||`default`);if(V(r)!=`object`)return r;throw TypeError(`@@toPrimitive must return a primitive value.`)}return(t===`string`?String:Number)(e)}function se(e){var t=oe(e,`string`);return V(t)==`symbol`?t:t+``}function H(e,t,n){return(t=se(t))in e?Object.defineProperty(e,t,{value:n,enumerable:!0,configurable:!0,writable:!0}):e[t]=n,e}var ce={fish:26,school:13,puffer:24,jelly:26,ray:44,eel:50,seahorse:22,crab:22,star:20,octopus:32,squid:36,nautilus:26,turtle:40,whale:92,shark:72,angler:30},U=new Set([`crab`,`star`]),W=new Set([`jelly`,`seahorse`,`nautilus`]),le=class{constructor(e){H(this,`canvas`,void 0),H(this,`ctx`,void 0),H(this,`cache`,document.createElement(`canvas`)),H(this,`W`,0),H(this,`H`,0),H(this,`dpr`,1),H(this,`agents`,[]),H(this,`food`,[]),H(this,`motes`,[]),H(this,`world`,{zone:0,creatures:[],species:{},decor:[],murk:0}),H(this,`raf`,0),H(this,`last`,0),H(this,`t`,0),H(this,`spot`,null),H(this,`seeded`,!1),H(this,`selected`,null),this.canvas=e;let t=e.getContext(`2d`);if(!t)throw Error(`no 2d context`);this.ctx=t}resize(e,t){let n=this.W===0;this.dpr=Math.min(2,window.devicePixelRatio||1),this.W=Math.max(1,Math.round(e)),this.H=Math.max(1,Math.round(t)),this.canvas.width=this.W*this.dpr,this.canvas.height=this.H*this.dpr,this.repaintStatic(),this.motes=R(this.W,this.H,this.look);for(let e of this.agents)n&&this.place(e),this.clampInto(e)}get look(){return j[Math.min(j.length-1,Math.max(0,this.world.zone))]??j[0]}repaintStatic(){this.cache.width=this.W*this.dpr,this.cache.height=this.H*this.dpr;let e=this.cache.getContext(`2d`);e&&(e.setTransform(this.dpr,0,0,this.dpr,0,0),P(e,this.W,this.H,this.look))}setWorld(e){let t=e.zone!==this.world.zone;this.world=e,t&&this.W&&(this.repaintStatic(),this.motes=R(this.W,this.H,this.look));let n=new Map(this.agents.map(e=>[e.id,e])),r=!this.seeded;this.seeded=!0,this.agents=e.creatures.map(e=>{let t=n.get(e.id)??this.spawn(e);return r&&(t.born=-10),t})}spawn(e){let t=this.world.species[e.species]??{kind:`fish`,colors:[`#88ccff`,`#ffffff`]},n=(e.id*9301+49297)%233280/233280,r=(ce[t.kind]??26)*(.65+e.genome.size*.7),i={id:e.id,species:e.species,kind:t.kind,g:e.genome,p:d(t.colors,e.genome),L:r,seed:n*100,x:0,y:0,vx:(n-.5)*20,vy:0,face:n>.5?1:-1,tx:0,ty:0,retarget:0,born:this.t};return this.W&&this.place(i),i}place(e){let t=e.seed/100%1;e.x=this.W*(.08+t*.84),e.y=U.has(e.kind)?M(e.x,this.H)-e.L*.22:this.H*(.14+t*7.31%1*.6),e.tx=e.x,e.ty=e.y,this.clampInto(e)}clampInto(e){e.x=Math.min(this.W-10,Math.max(10,e.x)),e.y=Math.min(M(e.x,this.H)-e.L*.22,Math.max(14,e.y))}spotlight(e){this.spot={id:e,until:this.t+5};let t=this.agents.find(t=>t.id===e);t&&(t.x=this.W/2,t.y=this.H*.45,t.born=this.t)}pick(e,t){let n=null,r=1/0;for(let i of this.agents){let a=Math.hypot(i.x-e,i.y-t);a<Math.max(16,i.L*.6)&&a<r&&(n=i,r=a)}return n?.id??null}feed(e,t){for(let n=0;n<3;n++)this.food.push({x:e+(n-1)*6,y:t+n*3,vy:10+n*3});for(let n of this.agents){let r=n.x-e,i=n.y-t,a=Math.hypot(r,i);a<50&&a>0&&!U.has(n.kind)&&(n.vx+=r/a*90,n.vy+=i/a*60)}this.food.length>18&&this.food.splice(0,this.food.length-18)}start(){if(this.raf)return;this.last=performance.now();let e=t=>{let n=Math.min(.05,(t-this.last)/1e3);this.last=t,this.step(n),this.draw(),this.raf=requestAnimationFrame(e)};this.raf=requestAnimationFrame(e)}stop(){cancelAnimationFrame(this.raf),this.raf=0}still(){this.step(0),this.draw()}step(e){this.t+=e;let t=1-this.world.murk*.5;for(let t of this.food)t.y=Math.min(M(t.x,this.H)-2,t.y+t.vy*e);for(let n of this.agents)U.has(n.kind)?this.walk(n,e):this.swim(n,e,t)}walk(e,t){if(e.kind===`star`)return;e.retarget-=t,e.retarget<=0&&(e.tx=Math.min(this.W-20,Math.max(20,e.x+(Math.random()-.5)*120)),e.retarget=3+Math.random()*5);let n=e.tx-e.x;e.vx=Math.abs(n)>2?Math.sign(n)*14:0,e.x+=e.vx*t,e.y=M(e.x,this.H)-e.L*.22}swim(e,t,n){let r=W.has(e.kind),i=e.L>60,a=(r?8:16+e.g.speed*38)*(i?.55:1)*n;e.retarget-=t;let o=e.tx,s=e.ty,c=this.nearestFood(e);if(c&&!r)o=c.x,s=c.y,Math.hypot(c.x-e.x,c.y-e.y)<e.L*.4&&this.food.splice(this.food.indexOf(c),1);else if(e.retarget<=0){let t=e.g.glow>.5?.35:0;e.tx=this.W*(.06+Math.random()*.88),e.ty=this.H*(.12+t+Math.random()*(.55-t)),e.retarget=3+Math.random()*6}let l=0,u=0,d=o-e.x,f=s-e.y,p=Math.hypot(d,f)||1;l+=d/p*a-e.vx,u+=f/p*a*.6-e.vy;let m=0,h=0,g=0,_=0,v=0;for(let t of this.agents){if(t===e)continue;let n=t.x-e.x,r=t.y-e.y,i=Math.hypot(n,r);i<(e.L+t.L)*.45&&i>0&&(l-=n/i*30,u-=r/i*30),t.species===e.species&&i<70&&(m++,h+=t.x,g+=t.y,_+=t.vx,v+=t.vy)}if(m){let t=e.g.schooling;l+=((h/m-e.x)*.6+(_/m-e.vx))*t,u+=((g/m-e.y)*.6+(v/m-e.vy))*t}let y=r?.6:1.6;e.vx+=l*y*t,e.vy+=u*y*t,r&&(e.vy+=Math.sin(this.t*1.6+e.seed)*4*t);let b=Math.hypot(e.vx,e.vy),x=a*2.2;b>x&&(e.vx*=x/b,e.vy*=x/b),e.x+=e.vx*t,e.y+=e.vy*t,(e.x<10||e.x>this.W-10)&&(e.vx*=-.6),this.clampInto(e),Math.abs(e.vx)>3&&(e.face=e.vx>0?1:-1)}nearestFood(e){let t=null,n=150;for(let r of this.food){let i=Math.hypot(r.x-e.x,r.y-e.y);i<n&&(t=r,n=i)}return t}draw(){let{ctx:e,W:t,H:n,t:r}=this;e.setTransform(1,0,0,1,0,0),e.drawImage(this.cache,0,0),e.setTransform(this.dpr,0,0,this.dpr,0,0),F(e,t,n,this.look,r),L(e,t,n,this.world.decor,r),I(e,t,n,this.look,r);let i=[...this.agents].sort((e,t)=>t.L-e.L);for(let e of i)this.drawAgent(e);e.fillStyle=`#e8c37a`;for(let t of this.food)e.beginPath(),e.arc(t.x,t.y,1.8,0,Math.PI*2),e.fill();z(e,this.motes,n,this.raf?1/60:0,r),B(e,t,n,this.world.murk,r)}drawAgent(e){let{ctx:t,t:n}=this,r=this.raf?Math.min(1,(n-e.born)/.8):1,i=r<1?.3+.7*(1-(1-r)**3):1;t.save(),t.translate(e.x,e.y),this.spot?.id===e.id&&n<this.spot.until&&(t.strokeStyle=`rgba(255,230,150,${.7*((this.spot.until-n)/5)})`,t.lineWidth=2,t.beginPath(),t.arc(0,0,e.L*(.7+.15*Math.sin(n*6)),0,Math.PI*2),t.stroke()),this.selected===e.id&&(t.strokeStyle=`rgba(255,255,255,0.75)`,t.setLineDash([3,4]),t.lineWidth=1.5,t.beginPath(),t.arc(0,0,e.L*.72,0,Math.PI*2),t.stroke(),t.setLineDash([]));let a=U.has(e.kind)||W.has(e.kind)?0:Math.max(-.4,Math.min(.4,Math.atan2(e.vy,Math.abs(e.vx)+1)*.6));t.scale(e.face*i,i),t.rotate(a);let o=Math.min(1,Math.hypot(e.vx,e.vy)/25+.25);if(e.kind===`school`)for(let r=0;r<5;r++)t.save(),t.translate(Math.cos(r*2.4+e.seed)*e.L*1.4+Math.sin(n+r)*2,Math.sin(r*1.7+e.seed)*e.L*.9),k(t,{kind:`school`,L:e.L,g:e.g,p:e.p,t:n+r*.3,seed:e.seed+r,beat:o}),t.restore();else k(t,{kind:e.kind,L:e.L,g:e.g,p:e.p,t:n,seed:e.seed,beat:o});t.restore()}},G=[`size`,`speed`,`hue`,`saturation`,`pattern`,`fins`,`tail`,`eyes`,`glow`,`schooling`],K=e=>Number.isFinite(e)?Math.min(1,Math.max(0,e)):.5;function q(e){let t=Math.max(1e-12,e());return Math.sqrt(-2*Math.log(t))*Math.cos(Math.PI*2*e())}var J=n(t).root,Y=[`common`,`uncommon`,`rare`,`epic`,`legendary`],X=J.rarity_weights??[60,26,10,3.4,.6],Z=J.pearls??[4,8,20,50,150];function Q(e,t,n){let r=Math.min(1.8,Math.max(.4,e/50)),i=(.4+1.2*K(t))*r,a=X.map((e,t)=>t>=2?e*i:e);return n+1>=s&&(a[0]=0,a[1]=0),a}function $(e,t){let n=e.reduce((e,t)=>e+(t>0?t:0),0),r=t()*n;for(let t=0;t<e.length;t++){let n=e[t]??0;if(!(n<=0)&&(r-=n,r<=0))return t}return 0}return e.DECOR=o,e.PEARLS=Z,e.PITY=s,e.RARITIES=Y,e.RARITY_WEIGHTS=X,e.SPECIES=i,e.Tank=le,e.ZONES=a,e.ZONE_LOOK=j,e.child=function(e,t,n){let r={...e},i=[],a=[];for(let o of G){let s=n()<.5?`a`:`b`,c=s===`a`?e[o]:t[o];n()<.35&&(c+=q(n)*.07),n()<.015&&(c=n(),a.push(o)),i.push(s),r[o]=K(c)}return{genome:r,from:i,mutated:a}},e.depthM=function(e){let t=c(e),n=a[t],r=a[t+1];return n?r?n.depth+Math.min(1,Math.max(0,(e-n.hours)/(r.hours-n.hours)))*(r.depth-n.depth):n.depth:0},e.drawCreature=k,e.fitness=function(e,t){let n=K(t),r=(1-n)*(.6*e.saturation+.4*e.speed)+n*(.6*e.glow+.4*e.eyes)+.3*(1-Math.abs(e.size-.55)*2);return Math.max(.01,r)},e.floorY=M,e.founder=function(e,t,n){let r={size:.5,speed:.5,hue:.5,saturation:.7,pattern:.1,fins:.5,tail:.5,eyes:.5,glow:.1,schooling:.5};e&&(r.glow=.75,r.eyes=.65),t&&(r.schooling=.9);for(let e of G)r[e]=K(r[e]+q(n)*.05);return r},e.hatch=function(e,t,n,r,o){let s=e=>a.findIndex(t=>t.id===e),c=i.filter(t=>s(t.zone)<=e),l=Q(t,n,r);Y.forEach((e,t)=>{c.some(t=>t.rarity===e)||(l[t]=0)});let u=Y[$(l,o)]??`common`,d=c.filter(e=>e.rarity===u),f=d[$(d.map(t=>s(t.zone)===e?2:1),o)]??c[0],p=Y.indexOf(u);return{species:f,rarity:u,sinceRare:p>=2?0:r+1,pearls:Z[p]??0}},e.paintDecor=L,e.paintPlants=I,e.paintStatic=P,e.palette=d,e.rarityWeights=Q,e.rng=function(e){let t=e>>>0;return()=>{t=t+0x6d2b79f5>>>0;let e=t;return e=Math.imul(e^e>>>15,e|1),e^=e+Math.imul(e^e>>>7,e|61),((e^e>>>14)>>>0)/4294967296}},e.traits=function(e){let t=[];return e.saturation<.12&&t.push(`albino`),e.size>.9&&t.push(`giant`),e.size<.1&&t.push(`tiny`),e.glow>.92&&t.push(`luminous`),e.speed>.92&&t.push(`swift`),Math.abs(e.hue-.5)>.4&&t.push(`recolored`),t},e.zoneIndex=c,e})({});