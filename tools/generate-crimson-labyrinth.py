"""Builds 'The Crimson Labyrinth' on top of Kaden's 'YOU WILLDIEAHHHHHH' (same scenes/ids/positions where they exist)."""
import json, copy

import sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
# usage: python3 tools/generate-crimson-labyrinth.py [original.json]
# input: Kaden's original export; output: src/templates/projects/the-crimson-labyrinth.adventure.json
src = json.load(open(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'you-willdieahhhhhh.original.adventure.json')))
adv = copy.deepcopy(src)
adv['id'] = 'crimson-labyrinth-v1'
adv['title'] = 'The Crimson Labyrinth'
adv['description'] = 'Spooky Labyrinth (built on YOU WILLDIEAHHHHHH)'
adv['settings'].update({'partyMode': 'allowSplit', 'gameOverNodeId': 'game-over', 'defaultMaxHp': 10, 'healthEnabled': True, 'deathAtZeroHealth': True, 'ghostsEnabled': False})
adv.pop('editor', None)

# ---------------------------------------------------------------- ids (Kaden's)
START, ENTRY, ALTAR, LONG, DEAD, FORK, SIDE, AFTER, WHICH, RIGHT, LEFT, BLUE, CRIMSON, CHEST, ONWARDS = (
    'C6iV-ymsov', 'yg74xdbtQD', 'Xav9aeOEuG', 'x6vLia-lj6', '7b8kjeMZ4c', 'fIJbW_AvYh', 'PRD-FY72A5', 'Qv38nYScni', 'ueR003Ed3M',
    'vBV27OocXP', 'hqmCtiQqH9', '99-mTkCm2a', 'VEXp5phEcQ', 'fuXEU7JRti', 'lQrssSpfX_')
DEAD_YET, FLIP = 'tag-abUV', 'tag-vvgO'
COURT, OBBY, MERCHANT, TRIAL, BODYROOM, HOLES, HARD, EASY, OVER = 'courtyard', 'ledges', 'merchant', 'trial', 'stripped-man', 'holes', 'whistling-tunnel', 'quiet-tunnel', 'game-over'

# ---------------------------------------------------------------- library
def tag(id, name, desc=None, **k):
    t = {'id': id, 'name': name, 'kind': 'plain', 'scopes': ['game'], 'quiet': True, **k}
    if desc: t['description'] = desc
    return t

for t in adv['tags']:
    if t['id'] == FLIP:
        t.pop('hasValue', None)
        t['start'] = 1  # on: the first East goes right (Kaden: "force player to go right first")
        t['description'] = 'Which Way? East goes right while this is on, left while off; East flips it.'
    if t['id'] == DEAD_YET:
        t['description'] = 'On once the party has seen the Dead End.'
adv['tags'] += [
    tag('crimson-placed', 'Crimson orb made', 'The glass orb was set on the pedestal in the crimson room.'),
    tag('blue-placed', 'Blue orb made', 'The glass orb was set on the pedestal in the blue room.'),
    tag('met-merchant', 'Met the merchant'),
    tag('trial-passed', 'Trial passed'),
    tag('merchant-cold', 'Merchant won\'t talk', 'The party lied to him and he saw through it.'),
    tag('body-burned', 'Body handed over', 'The party gave the stripped man to the merchant. He burned it.'),
    tag('man-revived', 'Man revived', 'The stripped man was brought back at the altar.'),
    tag('spell-merchant', "Merchant's words", "The merchant's spell: opens the courtyard door and the whistling hole."),
    tag('spell-true', "The stranger's words", "The revived man's spell: opens the courtyard door and the quiet hole."),
    tag('hole-hard-open', 'Whistling hole open'),
    tag('hole-easy-open', 'Quiet hole open'),
    tag('vines-cleared', 'Vines cleared', 'The vines in the whistling tunnel are gone.'),
    {'id': 'blade', 'name': 'Blade', 'kind': 'plain', 'scopes': ['item'], 'description': 'Can cut things (vines, rope).'},
]

def item(id, name, desc, **k):
    return {'id': id, 'name': name, 'description': desc, 'tags': [], **k}
adv['items'] = [
    item('short-sword', 'Short sword', 'Notched, but sharp enough.', tags=[{'tagId': 'blade'}]),
    item('hatchet', 'Hatchet', 'A small woodsman\'s hatchet.', tags=[{'tagId': 'blade'}]),
    item('copper-key', 'Copper key', 'Small, green at the edges. Warm to the touch.'),
    item('iron-key', 'Iron key', 'Heavy and plain. It hums faintly near the doors.'),
    item('glass-orb', 'Glass orb', 'Clear glass, fist-sized, perfectly smooth.'),
    item('crimson-orb', 'Crimson orb', 'The glass orb, now full of slow crimson smoke.'),
    item('blue-orb', 'Blue orb', 'The glass orb, now full of slow blue smoke.'),
    item('powder', 'Grey-purple powder', 'A pouch of fine grey-purple powder. It smells sharp and acidic. The merchant says it will "help you along".'),
    item('body', 'The stripped man', 'A man, stripped bare, cold but not stiff. He looks a lot like the merchant. Heavy.'),
]
adv['characters'] = [
    {'id': 'pc-1', 'name': 'Rook', 'stats': {}, 'tags': [], 'items': [{'itemId': 'short-sword', 'qty': 1}]},
    {'id': 'pc-2', 'name': 'Wren', 'stats': {}, 'tags': [], 'items': [{'itemId': 'hatchet', 'qty': 1}]},
    {'id': 'pc-3', 'name': 'Ash', 'stats': {}, 'tags': [], 'items': []},
]

# ---------------------------------------------------------------- helpers
ME = 'actingCharacter'
EVERYONE = {'type': 'select', 'pick': 'all', 'from': 'party'}
def has(itemId): return {'type': 'hasItem', 'target': ME, 'itemId': itemId}
def on(tagId): return {'type': 'hasTag', 'target': 'game', 'tagId': tagId}
def off(tagId): return {'type': 'not', 'condition': on(tagId)}
def any_(*c): return {'type': 'any', 'conditions': list(c)}
def all_(*c): return {'type': 'all', 'conditions': list(c)}
def give(i): return {'type': 'giveItem', 'target': ME, 'itemId': i, 'qty': 1}
def take(i): return {'type': 'removeItem', 'target': ME, 'itemId': i, 'qty': 1}
def set_(t): return {'type': 'addTag', 'target': 'game', 'tagId': t}
def say(t): return {'type': 'message', 'text': t}
def hurt(n, who=ME): return {'type': 'damage', 'target': who, 'amount': n}

def go(id, label, to, text=None, **k):
    r = {'type': 'goto', 'to': to}
    if text: r['text'] = text
    return {'id': id, 'label': label, 'resolution': r, **k}
def look(id, label, text, **k):
    """An inspect choice: pops up its description, they stay."""
    return go(id, label, '$stay', text, kind='explore', **k)
def depends(id, label, routes, otherwise, **k):
    return {'id': id, 'label': label, 'resolution': {'type': 'branch', 'routes': routes, 'otherwise': otherwise}, **k}

def node(id, title, text, x, y, choices, type='story', **k):
    return {'id': id, 'type': type, 'title': title, 'text': text, 'position': {'x': x, 'y': y}, 'tags': [], 'choices': choices, **k}

nodes = {n['id']: n for n in adv['nodes']}
def keep(id, **changes):
    n = nodes[id]
    n.update(changes)
    return n

# ---------------------------------------------------------------- the opening (Kaden's)
keep(START, title='The labyrinth gate', text='[Draft] A gate of black stone in the hillside. Cold air breathes out of it.', choices=[go('c-enter', 'Step inside', ENTRY)])
keep(ENTRY, title='Entrance hall', text='[Draft] A long hall. Torch brackets, no torches. Somewhere ahead, water drips.', choices=[go('c-deeper', 'Go deeper', FORK), go('c-gate', 'Back to the gate', START)])
keep(LONG, position={'x': 380, 'y': -40}, text='[Draft] The passage runs on and on and ends in smooth wall.', choices=[look('c-long-wall', 'Feel along the wall', 'Smooth stone, no seams. Whoever built this wanted you to walk all this way for nothing.'), go('c-long-back', 'Go back', FORK)])
keep(SIDE, text='[Draft] A cramped side room, empty except for dust.', choices=[go('_r3XoW_13Y', 'Go back', FORK)])
# Dead End: Kaden's on-enter flag stays; the note hints at red
dead = keep(DEAD, text='[Draft] The passage stops at a wall. A scrap of paper is pinned to it with a rusty nail.')
dead['choices'] = [
    look('c-note', 'Read the note', 'Most of it has rotted away. One line is still clear, written in something dark and red:\n\n**"Follow what was spilled, not what was promised."**\n\nBelow it, a rust-red smear runs down the stone to the floor.'),
    *dead['choices'],
]
keep(AFTER, text='[Draft] Past where the dead end was, the wall has opened into a new passage.')
# Which Way?: Kaden's North/East/West stay; add the iron-locked door and its frame
which = keep(WHICH, text='[Draft] Three ways out, and a heavy door set into the wall: dark wood, iron bands, an iron lock.')
door_try = lambda id, to, color: depends(
    id, 'Try the iron-locked door',
    [{'when': has('iron-key'), 'to': to, 'text': f'The iron key turns, then goes soft and hot in the lock and **melts away** to nothing. The door swings open.', 'effects': [take('iron-key')]}],
    {'to': '$stay', 'text': 'It won\'t budge. The lock is iron, old and heavy.'},
)
door_frame = lambda id, color: look(id, 'Look closely at the door frame', f'Running a hand along the frame, you find a faint stain of **{color}**, worn almost away where hands have touched it.',
                                    keywords=['inspect door', 'look at frame', 'door frame', 'inspect frame'])
which['choices'] = [c for c in which['choices']] + [door_try('c-which-door', BLUE, 'blue'), door_frame('c-which-frame', 'blue')]
# the two paths (Kaden's alternating East/West decides which one you get)
keep(LEFT, text='[Draft] A narrow path, rubble along one wall. Ahead: a heavy door, dark wood, iron bands, an iron lock. It looks exactly like the one at the crossroads.', choices=[
    look('c-rubble', 'Search the rubble', 'Under a loose stone, something glints: **a small copper key.**', once=True, effects=[give('copper-key')], keywords=['search rubble', 'search', 'loose stone']),
    door_try('c-left-door', CRIMSON, 'crimson'),
    door_frame('c-left-frame', 'crimson'),
    go('c-left-back', 'Go back', WHICH),
])
keep(RIGHT, text='[Draft] A path that slopes gently down. Further along, a nook in the wall.', choices=[
    look('6dRbvlO9gY', 'Inspect', 'Scratches on the floor lead toward the nook, as if something was dragged there and left.', keywords=['inspect']),
    go('AJiuulkn6S', 'Go to the nook', CHEST),
    go('c-right-back', 'Go back', WHICH),
])
keep(CHEST, title='The copper-locked chest', text='[Draft] In the nook sits a small wooden chest with a copper lock. The air around it tastes like a storm.', choices=[
    look('c-chest-force', 'Force the chest open', '**ZAP.** The copper lock spits a white-blue arc straight up your arm. Your teeth ache.', effects=[hurt(3)], keywords=['break chest', 'force chest', 'smash chest', 'break lock']),
    look('c-chest-unlock', 'Unlock it with the copper key', 'The copper key fits. The lid lifts. Inside, on old cloth: **an iron key** and **a glass orb**.',
         visibleIf=has('copper-key'), effects=[take('copper-key'), give('iron-key'), give('glass-orb')]),
    go('c-chest-back', 'Go back', RIGHT),
])

# ---------------------------------------------------------------- the orb rooms
def orb_room(id, color, other_tag, orb):
    n = nodes[id]
    done = f'{color}-placed'
    n.update(text=f'[Draft] Beyond the door: a round room, a stone pedestal in the middle with a shallow cup on top. An archway on the far side is sealed with a sheet of glass.', choices=[
        look(f'c-{color}-place', 'Set the glass orb on the pedestal', f'The orb settles into the cup. Smoke curls up inside it, **{color}**, then pours out of the pedestal and fills the room. When it clears, the orb is full of {color} smoke and the glass in the archway has gone.',
             visibleIf=has('glass-orb'), effects=[take('glass-orb'), give(orb), set_(done)], keywords=['place orb', 'put orb', 'orb on pedestal']),
        look(f'c-{color}-look', 'Look around', f'The walls are streaked faintly {color}, as if the smoke has filled this room many times before.'),
        {**go(f'c-{color}-out', 'Leave through the archway', COURT), 'enabledIf': on(done), 'lockedText': 'Sealed with glass.'},
    ])
orb_room(CRIMSON, 'crimson', 'blue-placed', 'crimson-orb')
orb_room(BLUE, 'blue', 'crimson-placed', 'blue-orb')
nodes[CRIMSON]['title'] = 'The crimson room'
nodes[BLUE]['title'] = 'The blue room'
nodes[CRIMSON]['hideTitle'] = True  # players don't see the colour in the title
nodes[BLUE]['hideTitle'] = True
nodes[CRIMSON]['position'] = {'x': -244, 'y': 1279}
nodes[BLUE]['position'] = {'x': 187, 'y': 1335}

# ---------------------------------------------------------------- courtyard
spell_known = any_(on('spell-merchant'), on('spell-true'))
court = node(COURT, 'The courtyard', '[Draft] Open sky, finally, though it looks wrong somehow. A crumbling path runs off along the edge of a drop. A narrow passage squeezes between two walls. A third path is overgrown with grey weeds. On the far wall stands another heavy door, just like the one you came through.', 0, 1700, [
    depends('c-court-door', 'Try the heavy door', [{'when': spell_known, 'to': HOLES, 'text': 'You speak the words. The door grinds open.'}],
            {'to': '$stay', 'text': "It won't budge. No lock, no handle you can find. Just old wood and iron."}),
    go('c-court-ledges', 'Take the crumbling path', OBBY, revealDestination=True),
    go('c-court-trial', 'Take the narrow passage', TRIAL, revealDestination=True),
    go('c-court-altar', 'Take the overgrown path', ALTAR, revealDestination=True),
])

LEVEL = [
    '................................................',
    '................................................',
    '................................................',
    '................................................',
    '............................................G...',
    '.................##.....................########',
    '.S..........##........##.....^.....##...########',
    '####...##...##.............#####........########',
    '####...##^^^##.............#####........########',
    '####...#######.............#####........########',
]
obby = node(OBBY, 'The broken ledges', '[Draft] The path drops away into a chasm. A line of broken ledges and spikes leads across to the far side, where someone is waiting.', -520, 1950, [
    {'id': 'c-ledges-cross', 'label': 'Cross the ledges', 'resolution': {'type': 'goto', 'to': '$stay'}, 'effects': [
        {'type': 'minigame', 'label': 'The broken ledges', 'prompt': 'Get across!', 'start': 'ready', 'game': {'kind': 'platform', 'level': LEVEL, 'lives': 3, 'damagePerFall': 1},
         'success': [say('You make it across.'), {'type': 'gotoNode', 'nodeId': MERCHANT}],
         'failure': [say('You scramble back onto the path, bruised.')]},
    ]},
    go('c-ledges-back', 'Back to the courtyard', COURT),
])
merchant = node(MERCHANT, 'The merchant', '[Draft] On the far side, a man sits on a crate beside a pack of wares. A merchant, by the look of him. He waves you over with a big smile.', -520, 2200, [
    look('c-merch-talk', 'Talk to him', '"Travellers! Thank the stones. My brother went on ahead, past the trial, and never came back. Bring him to me, alive or... however you find him. Do that, and I\'ll teach you the words that open the way out of here."\n\nHe presses a small pouch into your hands. "For the road. It helps."',
         once=True, effects=[set_('met-merchant'), give('powder')]),
    look('c-merch-talk-again', 'Talk to him again', '"My brother," he says. "Past the trial. Bring him to me."', visibleIf=on('met-merchant')),
    look('c-merch-powder', 'Ask about the powder', 'Grey-purple, fine as flour. It smells sharp, acidic. "Throw it on any vines in your way," he says. "Eats right through them. Trust me."',
         visibleIf=has('powder')),
    look('c-merch-give', 'Hand over the body', 'His face goes still. He takes the body without a word, drags it behind the crates, and a moment later you smell burning.\n\nWhen he comes back he is smiling again. "Thank you. The words you need are these." He says them slowly, twice.',
         visibleIf=all_(has('body'), on('met-merchant'), off('merchant-cold')), effects=[take('body'), set_('body-burned'), set_('spell-merchant')]),
    {'id': 'c-merch-lie', 'label': 'Tell him his brother is dead', 'visibleIf': all_(on('man-revived'), on('met-merchant'), off('spell-merchant'), off('merchant-cold')),
     'resolution': {'type': 'check', 'chance': {'base': 50}, 'label': 'Lie to him',
                    'success': {'to': '$stay', 'text': 'He watches your face for a long moment. Then he nods slowly. "Then he\'s at peace. A deal is a deal." He tells you the words, twice.', 'effects': [set_('spell-merchant')]},
                    'failure': {'to': '$stay', 'text': 'His smile stays exactly where it is, but his eyes go cold. "Liar." He turns his back on you and won\'t say another word.', 'effects': [set_('merchant-cold')]}}},
    look('c-merch-look', 'Look at him closely', 'The coat is too long in the arms. The boots are too new. And his face... you feel like you have seen it somewhere.'),
    go('c-merch-back', 'Head back to the courtyard', COURT),
])
trial = node(TRIAL, 'The sealed door', '[Draft] A stone door with a mouth carved into it. As you come close, the mouth speaks.', -170, 1950, [
    {'id': 'c-trial-answer', 'label': 'Answer the door', 'visibleIf': off('trial-passed'), 'resolution': {'type': 'goto', 'to': '$stay'}, 'effects': [
        {'type': 'minigame', 'label': 'The door\'s riddle', 'start': 'ready', 'game': {'kind': 'riddle', 'question': 'The more of me you take, the more of me you leave behind. What am I?', 'answers': ['footsteps', 'steps', 'footprints'], 'attempts': 3, 'hint': 'Look down as you walk.'},
         'success': [set_('trial-passed'), say('The mouth sighs. The door slides aside.'), {'type': 'gotoNode', 'nodeId': BODYROOM}],
         'failure': [say('The mouth snaps. Stone teeth catch your hand.'), hurt(2)]},
    ]},
    {**go('c-trial-through', 'Go through', BODYROOM), 'visibleIf': on('trial-passed')},
    go('c-trial-back', 'Back to the courtyard', COURT),
])
body = node(BODYROOM, 'A stripped man', '[Draft] A small cold room. On the floor lies a man, stripped bare. Same face as the merchant, but thinner, older, real.', -170, 2200, [
    look('c-body-look', 'Look at him', 'He has the same face as the man in the merchant\'s clothes. No wounds you can see. His hands are clenched, like he was holding on to something when he died.'),
    look('c-body-take', 'Pick up the body', 'He is heavy, but you manage. You carry him between you.', visibleIf=all_(off('body-burned'), off('man-revived'), {'type': 'not', 'condition': has('body')}), effects=[give('body')]),
    go('c-body-back', 'Back to the courtyard', COURT),
])
# the altar: Kaden's Altar Room
revive_man = {
    'id': 't-altar-body', 'keywords': ['lay body on altar', 'put body on altar', 'place body on altar', 'body on altar', 'lay him on altar', 'revive him', 'revive body'],
    'when': has('body'), 'to': '$stay',
    'text': 'You lay him on the stone. The stain on the altar darkens and spreads under him, and something pulls at all of you, a cold draw from the chest.\n\nHe gasps. His eyes open.',
    'effects': [
        take('body'),
        {'type': 'damage', 'target': EVERYONE, 'amount': {'type': 'formula', 'formula': 'self.hp / 2'}},
        set_('man-revived'), set_('spell-true'),
        {'type': 'whisper', 'target': ME, 'text': 'He grabs your collar and pulls you close. His voice is barely there.\n\n"The words... are these." He says them, twice. "And whatever he gave you, **don\'t trust him.** He took my clothes. He took my name."',
         'cover': 'The man pulls {whisper.name} close and whispers something only they can hear.'},
    ],
}
revive_friend = {
    'id': 't-altar-friend', 'keywords': ['lay friend on altar', 'put friend on altar', 'revive friend', 'revive companion', 'revive teammate', 'lay companion on altar'],
    'when': {'type': 'hasTag', 'target': {'type': 'select', 'pick': 'all', 'from': 'party', 'includeDead': True}, 'tagId': 'dead', 'quantifier': 'any'},
    'to': '$stay',
    'text': 'You lay them on the stone. The stain darkens and spreads, and something pulls at all of you, a cold draw from the chest.',
    'effects': [
        {'type': 'damage', 'target': EVERYONE, 'amount': {'type': 'formula', 'formula': 'self.hp / 2'}},
        {'type': 'revive', 'target': {'type': 'choose', 'by': 'actingPlayer', 'from': 'party', 'includeDead': True, 'filter': {'type': 'hasTag', 'target': 'self', 'tagId': 'dead'}, 'prompt': 'Who do you lay on the altar?'}, 'hp': {'type': 'formula', 'formula': 'self.maxHp / 2'}},
    ],
}
altar = keep(ALTAR, title='The altar', text='[Draft] A low stone altar under the open sky, worn smooth. A dark stain spreads across the top.', position={'x': 200, 'y': 1950}, choices=[
    {**look('c-altar-look', 'Examine the altar', 'Carvings run around the sides: a figure lying on the altar, and others standing around it with their hands raised. In every carving the standing figures look tired.\n\nThe stain on top is shaped, roughly, like a hand.'), 'commands': [revive_man, revive_friend]},
    go('c-altar-back', 'Back to the courtyard', COURT),
])

holes = node(HOLES, 'Two sealed holes', '[Draft] Behind the door, a round chamber. Two holes in the floor, each sealed with a disc of stone carved with words you can\'t read. There is no handle on this side of the door.', 560, 1950, [
    look('c-holes-merchant', "Speak the merchant's words over the left hole", 'The stone disc cracks and falls away into the dark. Air rushes up out of the hole with a long, high **whistle**.',
         visibleIf=all_(on('spell-merchant'), off('hole-hard-open')), effects=[set_('hole-hard-open')]),
    look('c-holes-true', "Speak the stranger's words over the right hole", 'The stone disc slides aside without a sound. Below, a quiet dark and the smell of earth.',
         visibleIf=all_(on('spell-true'), off('hole-easy-open')), effects=[set_('hole-easy-open')]),
    {**go('c-holes-hard', 'Climb down the whistling hole', HARD), 'enabledIf': on('hole-hard-open'), 'lockedText': 'Sealed with stone.', 'takenBy': 'some'},
    {**go('c-holes-easy', 'Climb down the quiet hole', EASY), 'enabledIf': on('hole-easy-open'), 'lockedText': 'Sealed with stone.', 'takenBy': 'some'},
], tags=[{'tagId': 'allow-split'}])
hard = node(HARD, 'The whistling tunnel', '[Draft] The wind never stops down here. It screams past you toward the surface, so loud you have to shout. A few steps in, the tunnel is choked with thick grey vines. There is no climbing back up.', 450, 2250, [
    look('c-hard-vines-look', 'Look at the vines', 'Thick as your wrist, grey, and tough as rope. They don\'t budge when you pull.', visibleIf=off('vines-cleared')),
    {'id': 'c-hard-vines', 'label': 'Deal with the vines', 'visibleIf': off('vines-cleared'), 'resolution': {'type': 'goto', 'to': '$stay'}, 'useItem': {
        'routes': [
            {'itemTag': 'blade', 'to': '$stay', 'text': 'It takes a while, and the wind tears at you the whole time, but you hack a way through.', 'effects': [set_('vines-cleared')]},
            {'itemIds': ['powder'], 'consume': True, 'to': '$stay', 'text': 'You throw the powder at the vines. They hiss and blacken and fall apart. Then the wind catches the rest and throws it **straight back into your face**. It burns your eyes and throat like acid.', 'effects': [set_('vines-cleared'), hurt(3)]},
        ],
        'otherwise': {'to': '$stay', 'text': "That does nothing to the vines."},
    }},
    {'id': 'c-hard-push', 'label': 'Push on into the wind', 'enabledIf': on('vines-cleared'), 'lockedText': 'The vines are in the way.',
     'resolution': {'type': 'check', 'chance': {'base': 55}, 'success': {'to': ONWARDS, 'text': 'Head down, step by step, you fight your way through.'}, 'failure': {'to': '$stay', 'text': 'The wind knocks you off your feet and drags you back over the stones.', 'effects': [hurt(2)]}}},
])
easy = node(EASY, 'The quiet tunnel', '[Draft] Still air, soft earth underfoot. Roots hang from the ceiling. There is no climbing back up.', 760, 2250, [
    go('c-easy-on', 'Follow the tunnel', ONWARDS),
])
onwards = keep(ONWARDS, type='ending', title='Onwards and upwards', text='[Draft] The two tunnels meet in a cavern lit from somewhere far above. (To be continued: this is where the orb comes into play.)', position={'x': 600, 'y': 2520}, choices=[])
over = node(OVER, 'Lost in the labyrinth', '[Draft] The labyrinth keeps you.', 950, 2520, [], type='ending')

adv['nodes'] = [n for n in adv['nodes']] + [court, obby, merchant, trial, body, holes, hard, easy, over]
out = os.path.join(HERE, '..', 'src', 'templates', 'projects', 'the-crimson-labyrinth.adventure.json')
json.dump(adv, open(out, 'w'), indent=2, ensure_ascii=False)
print('scenes', len(adv['nodes']), 'items', len(adv['items']), 'tags', len(adv['tags']))
