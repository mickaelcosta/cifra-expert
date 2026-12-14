\version "2.24.0"
\header {
  title = "Chorinho de Boas-Vindas"
  subtitle = "Choro · cifra de demonstração do Cifra Expert"
  composer = "Composição original · domínio público (CC0)"
  tagline = ##f
}
#(set-global-staff-size 17.5)
\paper { #(set-paper-size "a4") indent = 0 top-margin = 12 bottom-margin = 12 left-margin = 14 right-margin = 14 markup-system-spacing.padding = 4 system-system-spacing.basic-distance = 14 page-count = 1 }
mel = \fixed c'' { \key d \minor \time 2/4 \tempo "Choro" 4 = 80 r4 a,16 cis e g  \repeat volta 2 { 
f8 e16 d a,8 d16 f | a8 g16 f e d cis d | e16 a, cis e g f e d | cis8 e16 g bes a g f |
e16 g bes a g f e d | cis4 r16 a, cis e | f16 e f a d' a f d | fis16 a c' d' c' a fis d |
bes8 g16 d bes, d g bes | a16 bes a g fis g bes d' | a8 f16 d a, d f a | g16 f e d e f g a |
gis8 e16 gis b d' b gis | a16 g f e d cis b, a, | d8 f16 a d'8 a16 f | } \alternative { { d4 a,16 cis e g | } { d4 r16 c d e | } } \mark \markup \box B f8 a16 c' a8 f16 c | a16 g f e f a c' a | g8 e16 c bes, c e g | bes16 a g e g bes d' c' |
c'8 bes16 g e8 g16 bes | a8 f16 c f4 | a16 c' es' c' a f es c | es4 r16 f a c' |
d'8 bes16 f d8 f16 bes | des'8 bes16 f des8 f16 bes | a8 f16 c a,8 c16 f | fis16 a c' d' c' a fis d |
bes8 g16 d f8 a16 c' | bes16 a g e c e g bes | a8 c'16 a f8 c16 a, | f4 r16 a, cis e | \mark \markup \box A 
f8 e16 d a,8 d16 f | a8 g16 f e d cis d | e16 a, cis e g f e d | cis8 e16 g bes a g f |
e16 g bes a g f e d | cis4 r16 a, cis e | f16 e f a d' a f d | fis16 a c' d' c' a fis d |
bes8 g16 d bes, d g bes | a16 bes a g fis g bes d' | a8 f16 d a, d f a | g16 f e d e f g a |
gis8 e16 gis b d' b gis | a16 g f e d cis b, a, | d8 f16 a d'8 a16 f | d4 r4 \bar "|." }
melp = \fixed c'' { \key d \minor \time 2/4 \tempo "Choro" 4 = 80 r4 a,16 cis e g  \bar ".|:" 
f8 e16 d a,8 d16 f | a8 g16 f e d cis d | e16 a, cis e g f e d | cis8 e16 g bes a g f |
e16 g bes a g f e d | cis4 r16 a, cis e | f16 e f a d' a f d | fis16 a c' d' c' a fis d |
bes8 g16 d bes, d g bes | a16 bes a g fis g bes d' | a8 f16 d a, d f a | g16 f e d e f g a |
gis8 e16 gis b d' b gis | a16 g f e d cis b, a, | d8 f16 a d'8 a16 f | \set Score.repeatCommands = #(list (list 'volta (markup #:sans #:bold "1."))) d4 a,16 cis e g | \set Score.repeatCommands = #(list (list 'volta #f) 'end-repeat (list 'volta (markup #:sans #:bold "2."))) d4 r16 c d e | \set Score.repeatCommands = #'((volta #f)) \mark \markup \box B f8 a16 c' a8 f16 c | a16 g f e f a c' a | g8 e16 c bes, c e g | bes16 a g e g bes d' c' |
c'8 bes16 g e8 g16 bes | a8 f16 c f4 | a16 c' es' c' a f es c | es4 r16 f a c' |
d'8 bes16 f d8 f16 bes | des'8 bes16 f des8 f16 bes | a8 f16 c a,8 c16 f | fis16 a c' d' c' a fis d |
bes8 g16 d f8 a16 c' | bes16 a g e c e g bes | a8 c'16 a f8 c16 a, | f4 r16 a, cis e | \mark \markup \box A 
f8 e16 d a,8 d16 f | a8 g16 f e d cis d | e16 a, cis e g f e d | cis8 e16 g bes a g f |
e16 g bes a g f e d | cis4 r16 a, cis e | f16 e f a d' a f d | fis16 a c' d' c' a fis d |
bes8 g16 d bes, d g bes | a16 bes a g fis g bes d' | a8 f16 d a, d f a | g16 f e d e f g a |
gis8 e16 gis b d' b gis | a16 g f e d cis b, a, | d8 f16 a d'8 a16 f | d4 r4 \bar "|." }
harm = \chordmode { a2:7 d2:m d2:m a2:7 a2:7 a2:7 a2:7 d2:m d2:7 g2:m g2:m d2:m d2:m e2:7 a2:7 d2:m d4:m a4:7 d4:m c4:7 f2 f2 c2:7 c2:7 c2:7 f2 f2:7 f2:7 bes2 bes2:m f2/c d2:7 g2:m7 c2:7 f2 f4 a4:7 d2:m d2:m a2:7 a2:7 a2:7 a2:7 d2:m d2:7 g2:m g2:m d2:m d2:m e2:7 a2:7 d2:m d2:m }
\score {
  << \new ChordNames { \set chordChanges = ##f \harm }
     \new Staff \with { instrumentName = "" } \melp >>
  \layout { \context { \Score \remove "Volta_engraver" \override BarNumber.break-visibility = #end-of-line-invisible } \context { \Staff \consists "Volta_engraver" \override VoltaBracket.edge-height = #'(1.2 . 1.2) \override VoltaBracket.padding = #2.2 \override VoltaBracket.font-encoding = #'latin1 \override VoltaBracket.font-family = #'sans } }
}
\score {
  \unfoldRepeats <<
    \new Staff \with { midiInstrument = "flute" midiMinimumVolume = #0.75 midiMaximumVolume = #0.9 } \mel
    \new Staff \with { midiInstrument = "acoustic guitar (nylon)" midiMinimumVolume = #0.5 midiMaximumVolume = #0.6 } { \time 2/4 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 \repeat volta 2 { r16 <d' f' a'>8 <d' f' a'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <c' fis' a'>8 <c' fis' a'>16 r16 <c' fis' a'>8 <c' fis' a'>16 r16 <d' g' bes'>8 <d' g' bes'>16 r16 <d' g' bes'>8 <d' g' bes'>16 r16 <d' g' bes'>8 <d' g' bes'>16 r16 <d' g' bes'>8 <d' g' bes'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' gis' b'>8 <d' gis' b'>16 r16 <d' gis' b'>8 <d' gis' b'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' f' a'>8 <d' f' a'>16 } \alternative { { r16 <d' f' a'>8 <d' f' a'>16 r16 <cis' e' g'>8 <cis' e' g'>16 } { r16 <d' f' a'>8 <d' f' a'>16 r16 <c' e' bes'>8 <c' e' bes'>16 } } r16 <c' f' a'>8 <c' f' a'>16 r16 <c' f' a'>8 <c' f' a'>16 r16 <c' f' a'>8 <c' f' a'>16 r16 <c' f' a'>8 <c' f' a'>16 r16 <c' e' bes'>8 <c' e' bes'>16 r16 <c' e' bes'>8 <c' e' bes'>16 r16 <c' e' bes'>8 <c' e' bes'>16 r16 <c' e' bes'>8 <c' e' bes'>16 r16 <c' e' bes'>8 <c' e' bes'>16 r16 <c' e' bes'>8 <c' e' bes'>16 r16 <c' f' a'>8 <c' f' a'>16 r16 <c' f' a'>8 <c' f' a'>16 r16 <c' es' a'>8 <c' es' a'>16 r16 <c' es' a'>8 <c' es' a'>16 r16 <c' es' a'>8 <c' es' a'>16 r16 <c' es' a'>8 <c' es' a'>16 r16 <d' f' bes'>8 <d' f' bes'>16 r16 <d' f' bes'>8 <d' f' bes'>16 r16 <des' f' bes'>8 <des' f' bes'>16 r16 <des' f' bes'>8 <des' f' bes'>16 r16 <c' f' a'>8 <c' f' a'>16 r16 <c' f' a'>8 <c' f' a'>16 r16 <c' fis' a'>8 <c' fis' a'>16 r16 <c' fis' a'>8 <c' fis' a'>16 r16 <d' f' bes'>8 <d' f' bes'>16 r16 <d' f' bes'>8 <d' f' bes'>16 r16 <c' e' bes'>8 <c' e' bes'>16 r16 <c' e' bes'>8 <c' e' bes'>16 r16 <c' f' a'>8 <c' f' a'>16 r16 <c' f' a'>8 <c' f' a'>16 r16 <c' f' a'>8 <c' f' a'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <c' fis' a'>8 <c' fis' a'>16 r16 <c' fis' a'>8 <c' fis' a'>16 r16 <d' g' bes'>8 <d' g' bes'>16 r16 <d' g' bes'>8 <d' g' bes'>16 r16 <d' g' bes'>8 <d' g' bes'>16 r16 <d' g' bes'>8 <d' g' bes'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' gis' b'>8 <d' gis' b'>16 r16 <d' gis' b'>8 <d' gis' b'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <cis' e' g'>8 <cis' e' g'>16 r16 <d' f' a'>8 <d' f' a'>16 r16 <d' f' a'>8 <d' f' a'>16 <d' f' a'>4 r4 }
    \new Staff \with { midiInstrument = "acoustic bass" midiMinimumVolume = #0.7 midiMaximumVolume = #0.8 } { \clef bass \time 2/4 a,,4 e,4 \repeat volta 2 { d,4 a,,4 d,4 a,,4 a,,4 e,4 a,,4 e,4 a,,4 e,4 a,,4 e,4 d,4 a,,4 d,4 a,,4 g,,4 d,4 g,,4 d,4 d,4 a,,4 d,4 a,,4 e,4 b,,4 a,,4 e,4 d,4 a,,4 } \alternative { { d,4 a,,4 } { d,4 c,4 } } f,,4 c,4 f,,4 c,4 c,4 g,,4 c,4 g,,4 c,4 g,,4 f,,4 c,4 f,,4 c,4 f,,4 c,4 bes,,4 f,4 bes,,4 f,4 c,4 f,4 d,4 a,,4 g,,4 d,4 c,4 g,,4 f,,4 c,4 f,,4 a,,4 d,4 a,,4 d,4 a,,4 a,,4 e,4 a,,4 e,4 a,,4 e,4 a,,4 e,4 d,4 a,,4 d,4 a,,4 g,,4 d,4 g,,4 d,4 d,4 a,,4 d,4 a,,4 e,4 b,,4 a,,4 e,4 d,4 a,,4 d,4 r4 }
  >>
  \midi { \tempo 4 = 80 }
}
