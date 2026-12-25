// Speaks scripts/sample/script.json with a macOS system voice and writes:
//   voice.wav      mono 16-bit audio
//   words.json     word-level timestamps, in the TranscriptWord shape
//   envelope.json  per-frame loudness (30fps), used to drive the presenter's mouth
//
// Usage: swift scripts/sample/voice.swift scripts/sample/script.json .data/sample
import AVFoundation
import Foundation

struct Line: Decodable { let text: String; let pauseAfter: Double }
struct Script: Decodable { let voice: String; let rate: Float; let leadIn: Double; let lines: [Line] }
struct Word: Encodable { let word: String; let start: Double; let end: Double; let confidence: Double; let isFiller: Bool }

let args = CommandLine.arguments
let script = try JSONDecoder().decode(Script.self, from: Data(contentsOf: URL(fileURLWithPath: args[1])))
let outDir = URL(fileURLWithPath: args[2])
let fillers: Set<String> = ["um", "uh", "uhm", "hmm", "mhm", "er", "ah"]

guard let voice = AVSpeechSynthesisVoice.speechVoices().first(where: { $0.name == script.voice && $0.language == "en-US" }) else {
  fatalError("Voice \(script.voice) is not installed")
}

var samples: [Float] = []
var sampleRate = 22050.0
var words: [Word] = []

/// Reports each word as its audio is about to be written, which gives sample-exact onsets.
final class WordClock: NSObject, AVSpeechSynthesizerDelegate {
  var written = 0
  var marks: [(NSRange, Int)] = []
  func speechSynthesizer(_ s: AVSpeechSynthesizer, willSpeakRangeOfSpeechString range: NSRange, utterance: AVSpeechUtterance) {
    marks.append((range, written))
  }
}

func speak(_ text: String) -> (samples: [Float], marks: [(NSRange, Int)]) {
  let synth = AVSpeechSynthesizer()
  let clock = WordClock()
  synth.delegate = clock
  let utterance = AVSpeechUtterance(string: text)
  utterance.voice = voice
  utterance.rate = script.rate
  var out: [Float] = []
  var done = false
  synth.write(utterance) { buffer in
    guard let pcm = buffer as? AVAudioPCMBuffer else { return }
    if pcm.frameLength == 0 { done = true; return }
    sampleRate = pcm.format.sampleRate
    let n = Int(pcm.frameLength)
    if let f = pcm.floatChannelData {
      out.append(contentsOf: UnsafeBufferPointer(start: f[0], count: n))
    } else if let i = pcm.int16ChannelData {
      out.append(contentsOf: UnsafeBufferPointer(start: i[0], count: n).map { Float($0) / 32768 })
    }
    clock.written = out.count
  }
  let deadline = Date().addingTimeInterval(20)
  while !done && Date() < deadline { RunLoop.current.run(until: Date().addingTimeInterval(0.01)) }
  return (out, clock.marks)
}

/// Trims leading/trailing digital silence so pauses are controlled only by the script.
func trimmed(_ s: [Float]) -> (samples: [Float], offset: Int) {
  let floor: Float = 0.004
  guard let a = s.firstIndex(where: { abs($0) > floor }), let b = s.lastIndex(where: { abs($0) > floor }) else { return (s, 0) }
  return (Array(s[a...b]), a)
}

let lead = script.leadIn
for (index, line) in script.lines.enumerated() {
  let spoken = speak(line.text)
  if index == 0 { samples += [Float](repeating: 0, count: Int(lead * sampleRate)) }
  let (body, offset) = trimmed(spoken.samples)
  let base = Double(samples.count) / sampleRate
  let ns = line.text as NSString
  // Tokenise on spaces, so punctuation stays on the word like Deepgram's punctuated_word.
  var tokens: [(String, NSRange)] = []
  var cursor = 0
  for piece in line.text.split(separator: " ") {
    let r = ns.range(of: String(piece), range: NSRange(location: cursor, length: ns.length - cursor))
    tokens.append((String(piece), r)); cursor = r.location + r.length
  }
  let bodyDuration = Double(body.count) / sampleRate
  var last = 0.0
  var resolved: [Double] = tokens.map { token in
    guard let mark = spoken.marks.first(where: { NSIntersectionRange($0.0, token.1).length > 0 }) else {
      fatalError("No timing for \"\(token.0)\" in: \(line.text)")
    }
    last = max(last, min(bodyDuration, Double(max(0, mark.1 - offset)) / sampleRate))
    return last
  }
  // "$2.4 million" is spoken as one unit; share its time between the tokens it covers.
  var g = 0
  while g < resolved.count {
    var h = g + 1
    while h < resolved.count && resolved[h] - resolved[g] < 0.08 { h += 1 }
    if h - g > 1 {
      let from = resolved[g], to = h < resolved.count ? resolved[h] : bodyDuration
      for k in g..<h { resolved[k] = from + (to - from) * Double(k - g) / Double(h - g) }
    }
    g = h
  }
  for (i, t) in tokens.enumerated() {
    let start = resolved[i]
    let next = i + 1 < resolved.count ? resolved[i + 1] : bodyDuration
    let bare = t.0.lowercased().trimmingCharacters(in: .punctuationCharacters)
    let end = max(start + 0.06, next - 0.02)
    words.append(Word(word: t.0, start: ((base + start) * 1000).rounded() / 1000, end: ((base + end) * 1000).rounded() / 1000,
                      confidence: (0.95 + Double((i * 7 + index * 3) % 5) / 100), isFiller: fillers.contains(bare)))
  }
  samples += body
  samples += [Float](repeating: 0, count: Int(line.pauseAfter * sampleRate))
}

// WAV
var wav = Data()
func put<T: FixedWidthInteger>(_ v: T) { withUnsafeBytes(of: v.littleEndian) { wav.append(contentsOf: $0) } }
let pcm = samples.map { Int16(max(-1, min(1, $0)) * 32000) }
wav.append("RIFF".data(using: .ascii)!); put(UInt32(36 + pcm.count * 2)); wav.append("WAVEfmt ".data(using: .ascii)!)
put(UInt32(16)); put(UInt16(1)); put(UInt16(1)); put(UInt32(sampleRate)); put(UInt32(sampleRate * 2)); put(UInt16(2)); put(UInt16(16))
wav.append("data".data(using: .ascii)!); put(UInt32(pcm.count * 2))
pcm.withUnsafeBytes { wav.append(contentsOf: $0) }
try wav.write(to: outDir.appendingPathComponent("voice.wav"))

// Loudness per video frame
let perFrame = sampleRate / 30
let frames = Int(Double(samples.count) / perFrame)
var envelope: [Double] = []
for f in 0..<frames {
  let a = Int(Double(f) * perFrame), b = min(samples.count, Int(Double(f + 1) * perFrame))
  var sum: Float = 0
  for i in a..<b { sum += samples[i] * samples[i] }
  envelope.append(Double((sum / Float(max(1, b - a))).squareRoot()))
}
let peak = envelope.max() ?? 1
envelope = envelope.map { (($0 / peak) * 1000).rounded() / 1000 }

let encoder = JSONEncoder()
try encoder.encode(words).write(to: outDir.appendingPathComponent("words.json"))
try encoder.encode(envelope).write(to: outDir.appendingPathComponent("envelope.json"))
print("words \(words.count)  fillers \(words.filter { $0.isFiller }.count)  duration \(Double(samples.count) / sampleRate)s  frames \(frames)")
