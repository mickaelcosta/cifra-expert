# Gera o .ly do "Chorinho de Boas-Vindas" (composição original, CC0)
MEL_A = """a,16 cis e g |
f8 e16 d a,8 d16 f | a8 g16 f e d cis d | e16 a, cis e g f e d | cis8 e16 g bes a g f |
e16 g bes a g f e d | cis4 r16 a, cis e | f16 e f a d' a f d | fis16 a c' d' c' a fis d |
bes8 g16 d bes, d g bes | a16 bes a g fis g bes d' | a8 f16 d a, d f a | g16 f e d e f g a |
gis8 e16 gis b d' b gis | a16 g f e d cis b, a, | d8 f16 a d'8 a16 f |"""
MEL_B = """f8 a16 c' a8 f16 c | a16 g f e f a c' a | g8 e16 c bes, c e g | bes16 a g e g bes d' c' |
c'8 bes16 g e8 g16 bes | a8 f16 c f4 | a16 c' es' c' a f es c | es4 r16 f a c' |
d'8 bes16 f d8 f16 bes | des'8 bes16 f des8 f16 bes | a8 f16 c a,8 c16 f | fis16 a c' d' c' a fis d |
bes8 g16 d f8 a16 c' | bes16 a g e c e g bes | a8 c'16 a f8 c16 a, | f4 r16 a, cis e |"""
A = ["d:m"]*4 + ["a:7"]*8 + ["d:m"]*2 + ["d:7"]*2 + ["g:m"]*4 + ["d:m"]*4 + ["e:7"]*2 + ["a:7"]*2 + ["d:m"]*2
END1 = ["d:m", "a:7"]; END2 = ["d:m", "c:7"]; ENDF = ["d:m", "d:m"]
B = ["f"]*4 + ["c:7"]*6 + ["f"]*2 + ["f:7"]*4 + ["bes"]*2 + ["bes:m"]*2 + ["f/c"]*2 + ["d:7"]*2 + ["g:m7"]*2 + ["c:7"]*2 + ["f"]*3 + ["a:7"]
GTR = {"d:m":"<d' f' a'>","a:7":"<cis' e' g'>","d:7":"<c' fis' a'>","g:m":"<d' g' bes'>","e:7":"<d' gis' b'>","f":"<c' f' a'>",
       "c:7":"<c' e' bes'>","f:7":"<c' es' a'>","bes":"<d' f' bes'>","bes:m":"<des' f' bes'>","f/c":"<c' f' a'>","g:m7":"<d' f' bes'>"}
BAS = {"d:m":("d,","a,,"),"a:7":("a,,","e,"),"d:7":("d,","a,,"),"g:m":("g,,","d,"),"e:7":("e,","b,,"),"f":("f,,","c,"),
       "c:7":("c,","g,,"),"f:7":("f,,","c,"),"bes":("bes,,","f,"),"bes:m":("bes,,","f,"),"f/c":("c,","f,"),"g:m7":("g,,","d,")}
def cd(c, d):
    import re
    m = re.match(r"([a-g](?:es|is)?)(.*)", c); return m.group(1) + d + m.group(2)
def chords(beats):
    out = []
    for i in range(0, len(beats), 2):
        a, b = beats[i], beats[i+1]
        out.append(cd(a,"2") if a == b else cd(a,"4") + " " + cd(b,"4"))
    return " ".join(out)
def gtr(beats, final=False):
    o = [f"r16 {GTR[c]}8 {GTR[c]}16" for c in beats]
    if final: o[-2:] = [f"{GTR[beats[-2]]}4", "r4"]
    return " ".join(o)
def bas(beats, final=False):
    o = []
    for i, c in enumerate(beats):
        r, f = BAS[c]
        o.append(f"{f if (i % 2 and beats[i-1] == c) else r}4")
    if final: o[-1] = "r4"
    return " ".join(o)
def form(fn, final_fn=None):
    final_fn = final_fn or fn
    return (f"\\partial 4 {fn(['a:7'])[-0:] if False else ''}"
            f"\\repeat volta 2 {{ {fn(A)} }} \\alternative {{ {{ {fn(END1)} }} {{ {fn(END2)} }} }} "
            f"{fn(B)} {fn(A)} {final_fn(ENDF)}")
mel_end1 = "d4 a,16 cis e g |"; mel_end2 = "d4 r16 c d e |"; mel_endf = "d4 r4 \\bar \"|.\""
melody = (f"r4 {MEL_A.split('|')[0]} \\repeat volta 2 {{ {'|'.join(MEL_A.split('|')[1:])} }} "
          f"\\alternative {{ {{ {mel_end1} }} {{ {mel_end2} }} }} \\mark \\markup \\box B {MEL_B} "
          f"\\mark \\markup \\box A {'|'.join(MEL_A.split('|')[1:])} {mel_endf}")
V = lambda t: f"(list 'volta (markup #:sans #:bold \"{t}\"))"
melody_print = (f"r4 {MEL_A.split('|')[0]} \\bar \".|:\" {'|'.join(MEL_A.split('|')[1:])} "
          f"\\set Score.repeatCommands = #(list {V('1.')}) {mel_end1} "
          f"\\set Score.repeatCommands = #(list (list 'volta #f) 'end-repeat {V('2.')}) {mel_end2} "
          f"\\set Score.repeatCommands = #'((volta #f)) \\mark \\markup \\box B {MEL_B} "
          f"\\mark \\markup \\box A {'|'.join(MEL_A.split('|')[1:])} {mel_endf}")
def part(fn):
    pick = {"chords": "a2:7", "gtr": gtr(["a:7", "a:7"]), "bas": "a,,4 e,4"}[fn]
    f = {"chords": chords, "gtr": gtr, "bas": bas}[fn]
    ff = (lambda b: f(b, True)) if fn != "chords" else f
    return (f"{pick} \\repeat volta 2 {{ {f(A)} }} \\alternative {{ {{ {f(END1)} }} {{ {f(END2)} }} }} {f(B)} {f(A)} {ff(ENDF)}")
ly = r'''\version "2.24.0"
\header {
  title = "Chorinho de Boas-Vindas"
  subtitle = "Choro · cifra de demonstração do Cifra Expert"
  composer = "Composição original · domínio público (CC0)"
  tagline = ##f
}
#(set-global-staff-size 17.5)
\paper { #(set-paper-size "a4") indent = 0 top-margin = 12 bottom-margin = 12 left-margin = 14 right-margin = 14 markup-system-spacing.padding = 4 system-system-spacing.basic-distance = 14 page-count = 1 }
mel = \fixed c'' { \key d \minor \time 2/4 \tempo "Choro" 4 = 80 MEL }
melp = \fixed c'' { \key d \minor \time 2/4 \tempo "Choro" 4 = 80 MPRINT }
harm = \chordmode { CPRINT }
\score {
  << \new ChordNames { \set chordChanges = ##f \harm }
     \new Staff \with { instrumentName = "" } \melp >>
  \layout { \context { \Score \remove "Volta_engraver" \override BarNumber.break-visibility = #end-of-line-invisible } \context { \Staff \consists "Volta_engraver" \override VoltaBracket.edge-height = #'(1.2 . 1.2) \override VoltaBracket.padding = #2.2 \override VoltaBracket.font-encoding = #'latin1 \override VoltaBracket.font-family = #'sans } }
}
\score {
  \unfoldRepeats <<
    \new Staff \with { midiInstrument = "flute" midiMinimumVolume = #0.75 midiMaximumVolume = #0.9 } \mel
    \new Staff \with { midiInstrument = "acoustic guitar (nylon)" midiMinimumVolume = #0.5 midiMaximumVolume = #0.6 } { \time 2/4 GTR }
    \new Staff \with { midiInstrument = "acoustic bass" midiMinimumVolume = #0.7 midiMaximumVolume = #0.8 } { \clef bass \time 2/4 BAS }
  >>
  \midi { \tempo 4 = 80 }
}
'''
ly = ly.replace("CPRINT", "a2:7 " + " ".join(chords(x) for x in (A, END1, END2, B, A, ENDF))).replace("MPRINT", melody_print).replace("MEL", melody).replace("CH", part("chords")).replace("GTR", part("gtr")).replace("BAS", part("bas"))
open("chorinho-de-boas-vindas.ly", "w").write(ly)
