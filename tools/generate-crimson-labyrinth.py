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
    tag('shrine-used', 'Basin used', 'The basin before the Warden has been drunk from (it refills if the Warden beats you).'),
    tag('warden-down', 'Warden beaten', 'The Warden is beaten or spared; the arch to the pillar is open.'),
    tag('warden-spared', 'Warden spared', 'The party spared the Warden.'),
    tag('spell-true', "The stranger's words", "The revived man's spell: opens the courtyard door and the quiet hole."),
    tag('hole-hard-open', 'Whistling hole open'),
    tag('hole-easy-open', 'Quiet hole open'),
    tag('vines-cleared', 'Vines cleared', 'The vines in the whistling tunnel are gone.'),
    {'id': 'phantoms_left', 'name': 'Phantoms left', 'kind': 'plain', 'scopes': ['game'], 'hasValue': True, 'start': 4, 'quiet': True, 'description': 'Phantoms still haunting the wooden structure. They stop appearing at 0.'},
    tag('phantom-just', 'Phantom just now', 'Set after a phantom encounter so the next room is safe; cleared after the next choice.'),
    tag('sword-taken', 'Encrusted sword taken'),
    {'id': 'marked', 'name': 'Marked', 'kind': 'plain', 'scopes': ['node'], 'description': 'A maze room the party scratched a mark into.'},
    {'id': 'disarmed', 'name': 'Disarmed', 'kind': 'plain', 'scopes': ['node'], 'description': 'A maze trap that has been found and jammed.'},
    tag('flask-taken', 'Flask taken'),
    {'id': 'structure', 'name': 'Wooden structure', 'kind': 'plain', 'scopes': ['node'], 'description': 'Rooms of the wooden structure: phantoms can appear here.'},
    {'id': 'blade', 'name': 'Blade', 'kind': 'plain', 'scopes': ['item'], 'description': 'Can cut things (vines, rope).'},
]

def item(id, name, desc, **k):
    return {'id': id, 'name': name, 'description': desc, 'tags': [], **k}
adv['items'] = [
    item('short-sword', 'Short sword', 'Notched, but sharp enough.', tags=[{'tagId': 'blade'}], damage={'min': 1, 'max': 3}),
    item('hatchet', 'Hatchet', 'A small woodsman\'s hatchet.', tags=[{'tagId': 'blade'}], damage={'min': 1, 'max': 3}),
    item('encrusted_sword', 'Encrusted sword', 'An old sword crusted over with something pale that glitters. It hums faintly, and the hum gets louder in the dark.', tags=[{'tagId': 'blade'}], damage={'min': 3, 'max': 5}),
    item('flask', 'Small flask', 'Something thick and sweet. Drinking it closes wounds.', consumable=True, onUse=[{'type': 'heal', 'target': 'actingCharacter', 'amount': 4}]),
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
onwards = keep(ONWARDS, type='story', title='Onwards and upwards', text='[Draft] The two tunnels meet in a cavern lit from somewhere far above. Built into the far wall is a structure of old dark wood: beams, walkways, shuttered windows, all of it creaking.', position={'x': 600, 'y': 2520}, choices=[
    go('c-cavern-enter', 'Go into the wooden structure', 'w-gate'),
])
# ---------------------------------------------------------------- the wooden structure (phantoms)
WS = [{'tagId': 'structure'}]
def wroom(id, title, text, x, y, choices):
    return node(id, title, text, x, y, choices, tags=WS)
w_gate = wroom('w-gate', 'The gatehouse', '[Draft] A low wooden room. The boards are warped and grey. Doors lead deeper in, and a ladder goes up.', 600, 2760, [
    go('c-wg-hall', 'Go through the left door', 'w-hall', revealDestination=True),
    go('c-wg-stair', 'Climb the ladder', 'w-stair', revealDestination=True),
    go('c-wg-out', 'Back out to the cavern', ONWARDS),
])
w_hall = wroom('w-hall', 'The long hall', '[Draft] A long hall of wooden pillars. Something has scratched marks into every one of them at the same height.', 330, 2980, [
    look('c-wh-marks', 'Look at the marks', 'Four marks on every pillar, like fingers dragged through the wood. They are cold to the touch.'),
    go('c-wh-collapsed', 'Go to the far end', 'w-collapsed', revealDestination=True),
    go('c-wh-well', 'Take the side door', 'w-well', revealDestination=True),
    go('c-wh-back', 'Back to the gatehouse', 'w-gate'),
])
w_collapsed = wroom('w-collapsed', 'The collapsed room', '[Draft] Half of this room has fallen in. Beams lie across each other like bones.', 120, 3200, [
    look('c-wc-search', 'Search under the beams', 'Mostly rot and dust. Wedged under one beam: a scrap of cloth, pale and glittering, the same as nothing you have seen yet.', once=True),
    go('c-wc-back', 'Back to the long hall', 'w-hall'),
])
w_well = wroom('w-well', 'The well room', '[Draft] A round wooden room built around a stone well. A rope hangs from a crank, frayed through halfway down.', 450, 3220, [
    look('c-ww-look', 'Look into the well', 'Far down, under black water, something glints. Something long, crusted over.', visibleIf=off('sword-taken')),
    {'id': 'c-ww-climb', 'label': 'Climb down the well', 'visibleIf': off('sword-taken'), 'takenBy': 'one',
     'resolution': {'type': 'check', 'chance': {'base': 60}, 'label': 'Climb down',
                    'success': {'to': '$stay', 'text': 'Hand over hand down the slick stone. The water is so cold it burns. Your fingers close on a hilt: **an encrusted sword.** It hums as you pull it free.', 'effects': [give('encrusted_sword'), set_('sword-taken')]},
                    'failure': {'to': '$stay', 'text': 'Your foot slips on the wet stone and you scrape down the wall before you catch the rope. You climb back up, bleeding.', 'effects': [hurt(2)]}}},
    go('c-ww-gallery', 'Go up the narrow stairs', 'w-gallery', revealDestination=True),
    go('c-ww-back', 'Back to the long hall', 'w-hall'),
])
w_stair = wroom('w-stair', 'The stairwell', '[Draft] The ladder comes up into a tall stairwell. Stairs wind up and down into the dark, and one landing has a door.', 850, 2980, [
    go('c-ws-gallery', 'Go up', 'w-gallery', revealDestination=True),
    go('c-ws-store', 'Try the door on the landing', 'w-store', revealDestination=True),
    go('c-ws-down', 'Back down the ladder', 'w-gate'),
])
w_store = wroom('w-store', 'The storeroom', '[Draft] Crates, barrels, sacks, all rotted. Nobody has been here in a very long time. Or nobody alive.', 1080, 3200, [
    look('c-wst-search', 'Search the crates', 'Empty, or full of dust. One crate has a lid nailed down from the inside.', once=True),
    go('c-wst-back', 'Back to the stairwell', 'w-stair'),
])
w_gallery = wroom('w-gallery', 'The upper gallery', '[Draft] A walkway high above the cavern floor, open on one side. At the far end, a heavy wooden door with no handle, and stairs leading down from the well room.', 650, 3420, [
    go('c-wga-door', 'Push the heavy door', 'w-exit', revealDestination=True),
    go('c-wga-stair', 'Go down to the stairwell', 'w-stair'),
    go('c-wga-well', 'Go down the narrow stairs', 'w-well'),
])
w_exit = node('w-exit', 'Beyond the structure', '[Draft] The door opens onto a stair cut into the rock. It goes down a long way, into stone corridors that all look the same.', 650, 3650, [
    go('c-wx-down', 'Go down into the corridors', 'm00'),
    go('c-wx-back', 'Back through the door', 'w-gallery'),
])

# ---------------------------------------------------------------- the maze (4×4), booby traps
OPEN = {('m00', 'm10'), ('m10', 'm20'), ('m00', 'm01'), ('m20', 'm21'), ('m30', 'm31'), ('m01', 'm02'), ('m11', 'm21'), ('m11', 'm12'), ('m31', 'm32'),
        ('m02', 'm12'), ('m22', 'm32'), ('m12', 'm13'), ('m22', 'm23'), ('m32', 'm33'), ('m13', 'm23'), ('m02', 'm03')}
OPEN |= {(b, a) for a, b in OPEN}
RANDOM_ONE = {'type': 'select', 'pick': 'random', 'from': 'group'}
here_has = lambda t: {'type': 'hasTag', 'target': 'currentNode', 'tagId': t}
TRAPS = {
    'm10': ('Darts hiss out of holes in the walls.', 'A tripwire, ankle-high. You step over it.', [hurt(2, RANDOM_ONE)]),
    'm21': ('The floor drops away under one of you into a shallow pit full of broken stone.', 'One flagstone sits a little lower than the others. You go around it.', [hurt(3, RANDOM_ONE)]),
    'm02': ('A blade swings down out of the ceiling.', 'A thin slot runs across the ceiling. You wait, and a blade swings through it, and you time your way past.', [hurt(3, RANDOM_ONE)]),
    'm13': ('The floor tilts, and you slide back down the way you came.', 'The floor here is hinged. You keep to the very edge.', [hurt(1, RANDOM_ONE), {'type': 'gotoNode', 'nodeId': 'm12'}]),
    'm22': ('A vent in the wall coughs out yellow gas. Everyone chokes.', 'There is a vent low in the wall with a crust of yellow around it. You hold your breath and hurry.', [hurt(1, EVERYONE)]),
    'm31': ('A plate clicks underfoot. Stones come rolling out of a gap in the wall.', 'A loose plate in the floor. You step over it.', [hurt(2, RANDOM_ONE)]),
}
def maze_cell(cid):
    x, y = int(cid[1]), int(cid[2])
    dirs = [('north', f'm{x}{y-1}'), ('east', f'm{x+1}{y}'), ('south', f'm{x}{y+1}'), ('west', f'm{x-1}{y}')]
    exits = [(d, t) for d, t in dirs if (cid, t) in OPEN]
    if cid == 'm33': exits.append(('east', 'shrine'))
    if cid == 'm00': exits.append(('up the stair', 'w-exit'))
    names = [d for d, _ in exits]
    say_exits = names[0] if len(names) == 1 else ', '.join(names[:-1]) + ' and ' + names[-1]
    text = f"[Draft] Grey stone corridors, all the same. Passages lead {say_exits}.{{if node.marked}} Someone has scratched an X into the wall here. Probably you.{{end}}"
    choices = [go(f'c-{cid}-{d.split()[0]}', f'Go {d}', t) for d, t in exits]
    choices.append(look(f'c-{cid}-mark', 'Scratch a mark on the wall', 'You scratch an X into the stone, deep enough to find again.', visibleIf={'type': 'not', 'condition': here_has('marked')}, effects=[{'type': 'addTag', 'target': 'currentNode', 'tagId': 'marked'}]))
    on_enter = []
    if cid in TRAPS:
        hit, spot, harm = TRAPS[cid]
        on_enter = [{'type': 'if', 'when': {'type': 'not', 'condition': here_has('disarmed')}, 'then': [
            {'type': 'roll', 'label': 'Spot the trap', 'chance': {'base': 35}, 'words': ['spotted', 'missed'],
             'success': [say(spot), {'type': 'addTag', 'target': 'currentNode', 'tagId': 'disarmed'}],
             'failure': [say(hit), *harm]},
        ]}]
        choices.append({'id': f'c-{cid}-search', 'label': 'Search for traps', 'visibleIf': {'type': 'not', 'condition': here_has('disarmed')},
                        'resolution': {'type': 'check', 'chance': {'base': 60}, 'label': 'Search',
                                       'success': {'to': '$stay', 'text': 'You find the mechanism and jam it with a sliver of stone. Safe, now.', 'effects': [{'type': 'addTag', 'target': 'currentNode', 'tagId': 'disarmed'}]},
                                       'failure': {'to': '$stay', 'text': "You search every crack and find nothing. That doesn't mean there's nothing."}}})
    if cid == 'm03':
        text += " A skeleton sits slumped against the end wall."
        choices.append(look('c-m03-skeleton', 'Search the skeleton', 'Its hand is closed around a small stoppered flask. It gives it up easily. **You take the flask.**', visibleIf=off('flask-taken'), effects=[give('flask'), set_('flask-taken')]))
    if cid == 'm30':
        text += " Words are scratched into the wall at the dead end."
        choices.append(look('c-m30-words', 'Read the scratched words', '"IT WANTS THE RIGHT COLOUR. I HAD THE WRONG ONE."\n\nUnderneath, in a different hand, just a tally of days.'))
    n = node(cid, f'Corridors {"ABCD"[x]}{y + 1}', text, 300 + x * 260, 3900 + y * 240, choices, hideTitle=True)  # players see no title; the DM sees the grid square
    if on_enter: n['onEnter'] = on_enter
    return n
maze = [maze_cell(f'm{x}{y}') for y in range(4) for x in range(4)]
pillar = node('pillar', 'The red pillar', '[Draft] The corridor opens into a round chamber. In the middle stands a pillar of deep red stone, taller than any of you, with a shallow cup carved into its top. The air smells like iron.', 1300, 4620, [
    look('c-pillar-read', 'Read the inscription', 'Letters cut around the base of the pillar, worn shallow:\n\n*Give me the colour of what was spilled, and I will open. Give me the colour of the cold, and I will take what I am owed.*'),
    {'id': 'c-pillar-orb', 'label': 'Place something in the cup', 'resolution': {'type': 'goto', 'to': '$stay'}, 'useItem': {
        'routes': [
            {'itemIds': ['crimson-orb'], 'consume': True, 'to': 'red-ending', 'text': 'The crimson orb settles into the cup. The smoke inside it pours down into the pillar, and the pillar splits along a seam you never saw, and opens.'},
            {'itemIds': ['blue-orb'], 'consume': True, 'to': 'harvest', 'text': 'The blue orb settles into the cup. The pillar goes cold. Then it starts to pull.'},
        ],
        'otherwise': {'to': '$stay', 'text': 'It sits in the cup. Nothing happens.'},
    }},
    go('c-pillar-back', 'Back the way you came', 'shrine'),
])
red_end = node('red-ending', 'Through the red pillar', '[Draft] Beyond the pillar, stairs climb toward daylight. (The ending: write what waits up there.)', 1300, 4860, [], type='ending')
harvest = node('harvest', 'The harvest', '[Draft] One by one, something is drawn out of each of you, thin and pale as breath, and pulled into the stone. The pillar glows blue. Your bodies stay standing for a long time.', 1600, 4860, [], type='ending')

phantom_enemy = {
    'id': 'phantom', 'name': 'Phantom', 'description': 'A pale shape that glows when it is close. Ordinary weapons pass right through it.',
    'stats': {}, 'maxHp': 7, 'tags': [], 'damage': {'min': 1, 'max': 3},
    'reactions': [
        {'id': 'r-phantom-through', 'name': 'Passes through', 'on': 'beforeEffect', 'match': {'categories': ['damage']}, 'priority': 1,
         'when': {'type': 'not', 'condition': {'type': 'hasItem', 'target': 'effectSource', 'itemId': 'encrusted_sword'}},
         'do': {'type': 'effects', 'effects': [say('Your weapon passes straight through it, like swinging at smoke.')]}},
        {'id': 'r-phantom-block', 'name': 'Untouchable', 'on': 'beforeEffect', 'match': {'categories': ['damage']}, 'priority': 2,
         'when': {'type': 'not', 'condition': {'type': 'hasItem', 'target': 'effectSource', 'itemId': 'encrusted_sword'}},
         'do': {'type': 'block'}},
    ],
}
adv['enemies'] = adv.get('enemies', []) + [phantom_enemy]
fled_hit = {'type': 'random', 'options': [
    {'weight': 60, 'effects': []},
    {'weight': 40, 'effects': [say('It rakes a cold hand across your back as you run.'), hurt(2)]},
]}
after_phantom = [set_('phantom-just')]
adv['pools'] = adv.get('pools', []) + [{'id': 'phantoms', 'name': 'Phantoms', 'entries': [
    {'id': 'phantom', 'name': 'A phantom', 'weight': 1, 'resolution': 'probabilistic', 'node': node('enc-phantom', 'A phantom', '[Draft] The air goes cold. A pale shape drifts out of the boards, glowing faintly, and turns toward you.', 1250, 2760, [
        {'id': 'c-ph-still', 'label': 'Keep very still', 'takenBy': 'group', 'resolution': {'type': 'check', 'chance': {'base': 55}, 'label': 'Keep still',
          'success': {'to': '$return', 'text': 'It drifts past, close enough that your breath fogs, and sinks back into the wood.', 'effects': after_phantom},
          'failure': {'to': '$return', 'text': 'It passes straight through you. For a moment you can\'t feel your hands.', 'effects': after_phantom + [hurt(2)]}}},
        {'id': 'c-ph-back', 'label': 'Back away slowly', 'takenBy': 'group', 'resolution': {'type': 'check', 'chance': {'base': 45}, 'label': 'Back away',
          'success': {'to': '$return', 'text': 'Step by step you back out of its way. It loses interest and fades.', 'effects': after_phantom},
          'failure': {'to': '$return', 'text': 'It follows, faster than you, and its cold catches you before it fades.', 'effects': after_phantom + [hurt(3)]}}},
        go('c-ph-fight', 'Fight it', 'enc-phantom-fight'),
    ], type='encounter')},
    {'id': 'phantom-fight', 'name': 'Fighting a phantom', 'weight': 0, 'resolution': 'combat', 'node': node('enc-phantom-fight', 'Fighting the phantom', '[Draft] It comes at you, glowing brighter.', 1250, 3000, [], type='encounter'),
     'enemies': [{'enemyId': 'phantom', 'count': 1}],
     'combat': {
        'intro': 'The phantom glows brighter and comes at you.',
        'victory': {'to': '$return', 'text': 'The encrusted blade bites, and the phantom tears apart like smoke in a draft.', 'effects': [{'type': 'modifyTag', 'target': 'game', 'tagId': 'phantoms_left', 'add': -1}] + after_phantom},
        'flee': {'chance': {'base': 75}, 'outcome': {'to': '$return', 'text': 'You run, and it doesn\'t follow.', 'effects': [fled_hit] + after_phantom}},
     }},
]}]
adv['triggers'] = adv.get('triggers', []) + [
    {'id': 't-phantom', 'name': 'A phantom appears', 'on': 'enterNode', 'chance': {'base': 30}, 'priority': 1,
     'when': all_({'type': 'hasTag', 'target': 'currentNode', 'tagId': 'structure'}, {'type': 'formula', 'formula': 'game.phantoms_left > 0'}, off('phantom-just')),
     'effects': [{'type': 'triggerEncounter', 'poolId': 'phantoms', 'entryId': 'phantom'}]},
    {'id': 't-glow', 'name': 'Something glows', 'on': 'enterNode', 'chance': {'base': 25}, 'priority': 2,
     'when': all_({'type': 'hasTag', 'target': 'currentNode', 'tagId': 'structure'}, {'type': 'formula', 'formula': 'game.phantoms_left > 0'}),
     'effects': [{'type': 'random', 'options': [
        {'weight': 1, 'effects': [say('Between the boards, a pale glow swells and fades.')]},
        {'weight': 1, 'effects': [say('Somewhere above you, the wood creaks, and something glows for a moment and is gone.')]},
        {'weight': 1, 'effects': [say('Your breath fogs. Then it doesn\'t.')]},
     ]}]},
    {'id': 't-phantom-calm', 'name': 'The next room is safe again', 'on': 'afterChoice', 'priority': 9, 'when': all_(on('phantom-just'), {'type': 'hasTag', 'target': 'currentNode', 'tagId': 'structure'}),
     'effects': [{'type': 'removeTag', 'target': 'game', 'tagId': 'phantom-just'}]},
]
# ---------------------------------------------------------------- the boss: the Warden (before the pillar)
# A three-stage, Undertale-style fight: every enemy turn is a dodge round; attacks are a strike bar (timing);
# ACTs build mercy, and sparing it is an ending of its own. Losing is not death: you wake by the shrine and can try again.
shrine = node('shrine', 'A basin of still water', '[Draft] The corridor widens. A stone basin stands against the wall, full to the brim with water so still it looks like glass. Past it, the passage slopes down toward a faint red light.', 1300, 4140, [
    look('c-shrine-drink', 'Drink from the basin', 'The water is cold and tastes of nothing at all. Your cuts close. Your breathing slows. **Everyone is healed.**', visibleIf=off('shrine-used'),
         effects=[{'type': 'heal', 'target': EVERYONE, 'amount': 99}, set_('shrine-used')]),
    look('c-shrine-dry', 'Look into the basin', 'The basin is dry. A thin line of salt marks where the water was.', visibleIf=on('shrine-used')),
    # one choice, routed: before the Warden is dealt with it leads to the ring; after, straight to the pillar (no bypass, even for the DM)
    depends('c-shrine-on', 'Follow the slope down', [{'when': on('warden-down'), 'to': 'pillar'}], {'to': 'warden-hall'}),
    go('c-shrine-back', 'Back into the corridors', 'm33'),
])
warden_hall = node('warden-hall', 'The hall before the pillar', '[Draft] A round hall with a ring of red stones set into the floor. Beyond it, through an arch, you can see the top of a red pillar. A figure in a long red robe and a white mask stands in the ring, between you and the arch. It has been waiting.', 1300, 4380, [
    go('c-warden-step', 'Step into the ring', 'enc-warden'),
    go('c-warden-back', 'Back up the slope', 'shrine'),
])
# Every enemy turn is a dodge round; each form runs its own attacks in order (one per turn) with a warning line first.
F1 = 'The Warden'
F2 = 'The Warden, unmasked'
F3 = 'What the Warden kept'
warden_enemy = {
    'id': 'warden', 'name': F1, 'description': '[Draft] Something in a long red robe and a smooth white mask. It has been standing in the ring for a very long time.',
    'stats': {}, 'maxHp': 54, 'tags': [], 'damage': {'min': 1, 'max': 2},
    'lines': ['Turn back.', 'The cup is not for you.', 'Every one of them said they had the right colour.'],
    'attacks': [
        {'text': 'The Warden lifts one hand. Thin red lines cut across the ring: where the spears will fly.', 'patterns': ['lances'], 'seconds': 6, 'speed': 1.15, 'damagePerHit': 1},
        {'text': 'It drags its hand down. Red rain, and spears through it.', 'patterns': ['rain', 'lances'], 'seconds': 6, 'speed': 1, 'damagePerHit': 1},
        {'text': 'Its robe sweeps the floor, and the floor sweeps back.', 'patterns': ['sweep', 'aimed'], 'seconds': 6, 'speed': 1.05, 'damagePerHit': 1},
    ],
    'spareAt': 100,
    'acts': [
        {'id': 'act-kneel', 'name': 'Kneel', 'mercy': 6, 'text': 'You kneel at the edge of the ring. The Warden stops, and tilts its mask at you.', 'stages': [1, 2]},
        {'id': 'act-orb', 'name': 'Show the crimson orb', 'mercy': 14, 'text': 'You hold up the crimson orb. The smoke inside it churns toward the Warden, and the Warden steps back.',
         'when': {'type': 'hasItem', 'target': 'anyInGroup', 'itemId': 'crimson-orb'}},
        {'id': 'act-words', 'name': "Speak the stranger's words", 'mercy': 25, 'stages': [2, 3], 'when': on('spell-true'),
         'text': 'You say the words the stranger whispered. The Warden goes very still. "Who taught you that?"'},
        {'id': 'act-lower', 'name': 'Lower your weapon', 'mercy': 25, 'stages': [3], 'text': 'You let your weapon drop. It clatters in the silence. The Warden is shaking.'},
    ],
    'stages': [
        {'atHp': 36, 'name': F2, 'text': '[Draft] The white mask cracks straight down the middle and falls away. Underneath is a face you almost recognise. The ring shrinks around you, and your heart turns blue and heavy: you can only jump now.',
         'lines': ['You have his face.', 'Why do you all have his face?'],
         'attacks': [
             {'text': 'Your heart is heavy and blue. Bones slide along the floor: jump them. Some hang from above: stay down.', 'patterns': ['bones'], 'soul': 'blue', 'box': 70, 'seconds': 7, 'speed': 1, 'damagePerHit': 1},
             {'text': 'Bones along the floor, and spears from the walls.', 'patterns': ['bones', 'lances'], 'soul': 'blue', 'box': 70, 'seconds': 7, 'speed': 1, 'damagePerHit': 2},
         ]},
        {'atHp': 18, 'name': F3, 'text': '[Draft] The robe tears open and the red light pours out of it, out of the Warden itself. It isn\'t angry anymore. It\'s afraid. Your heart is red again, and the ring starts to close.',
         'lines': ['Please.', 'I was told to keep it shut.', "If I let you through, what am I for?"], 'spareAt': 60,
         'attacks': [
             {'text': 'The walls of the ring close in. Blue light: stand still and let it pass. Orange light: keep moving.', 'patterns': ['colors'], 'box': 85, 'shrinkTo': 55, 'seconds': 7, 'speed': 1, 'damagePerHit': 2},
             {'text': 'Blue and orange, and red rain between them.', 'patterns': ['colors', 'rain'], 'box': 80, 'shrinkTo': 50, 'seconds': 8, 'speed': 1, 'damagePerHit': 2},
             {'text': 'It throws everything it has left.', 'patterns': ['spiral', 'bounce'], 'box': 70, 'shrinkTo': 50, 'seconds': 7, 'speed': 1.1, 'damagePerHit': 2},
         ]},
    ],
}
adv['enemies'] = adv.get('enemies', []) + [warden_enemy]
warden_done = [set_('warden-down')]
adv['pools'] = adv.get('pools', []) + [{'id': 'warden', 'name': 'The Warden', 'entries': [
    {'id': 'warden-fight', 'name': 'The Warden', 'weight': 0, 'resolution': 'combat', 'node': node('enc-warden', 'The Warden', '[Draft] The red stones flare. The Warden lifts its head.', 1600, 4380, [], type='encounter'),
     'enemies': [{'enemyId': 'warden', 'count': 1}],
     'combat': {
        'style': 'dodge', 'attack': 'timing',
        'intro': 'The Warden raises one long hand, and the air fills with red light.',
        'victory': {'to': 'pillar', 'text': '[Draft] The Warden folds in on itself like an empty robe. The red light drains into the floor. You walk through the arch.', 'effects': warden_done},
        'pacifist': {'to': 'pillar', 'text': '[Draft] The Warden sits down in the middle of the ring, very slowly, like something that has been standing for a hundred years. "Go on, then," it says. "I hope it\'s the right colour." You walk through the arch.', 'effects': warden_done + [set_('warden-spared')]},
        'defeat': {'to': 'shrine', 'text': '[Draft] Red light, and then nothing. You wake beside the basin, and it is full again.', 'effects': [{'type': 'removeTag', 'target': 'game', 'tagId': 'shrine-used'}]},
     }},
]}]

over = node(OVER, 'Lost in the labyrinth', '[Draft] The labyrinth keeps you.', 950, 2520, [], type='ending')

adv['nodes'] = [n for n in adv['nodes']] + [court, obby, merchant, trial, body, holes, hard, easy, w_gate, w_hall, w_collapsed, w_well, w_stair, w_store, w_gallery, w_exit, *maze, shrine, warden_hall, pillar, red_end, harvest, over]
out = os.path.join(HERE, '..', 'src', 'templates', 'projects', 'the-crimson-labyrinth.adventure.json')
json.dump(adv, open(out, 'w'), indent=2, ensure_ascii=False)
print('scenes', len(adv['nodes']), 'items', len(adv['items']), 'tags', len(adv['tags']))
