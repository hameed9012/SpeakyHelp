<#
  Mock interviewer for testing SpeakyHelp without a real call.

  Speaks interview questions through your default speakers/headphones using Windows
  text-to-speech. SpeakyHelp captures system audio, so these lines show up as
  "Interviewer" in the transcript, and Auto Mode should answer the real questions.

  Usage (in a second PowerShell window, while a SpeakyHelp session is running):
    powershell -ExecutionPolicy Bypass -File scripts\mock-interviewer.ps1
    powershell -ExecutionPolicy Bypass -File scripts\mock-interviewer.ps1 -Role "frontend developer"

  After each question, answer out loud into your mic, then press Enter for the next one.
#>
param(
  [string]$Role = "software engineer",
  [int]$Rate = 0   # -10 (slow) .. 10 (fast)
)

Add-Type -AssemblyName System.Speech
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voice.Rate = $Rate
$voice.SetOutputToDefaultAudioDevice()
$en = $voice.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'en-*' } | Select-Object -First 1
if ($en) { $voice.SelectVoice($en.VoiceInfo.Name) }

# Each step: what the interviewer says, and what SpeakyHelp should do with it.
$script = @(
  @{ say = "Hi, thanks for joining today. Can you hear me okay?"; expect = "Small talk: Auto Mode should NOT write an answer (or a very short one)." }
  @{ say = "Great. So, to start, tell me a little about yourself and why you're interested in this $Role role?"; expect = "Auto Mode should stream a first-person answer based on your resume." }
  @{ say = "Tell me about a time you had a disagreement with a teammate. How did you handle it?"; expect = "Behavioral answer (STAR style) should appear." }
  @{ say = "Tell me about a time you had a disagreement with a teammate. How did you handle it?"; expect = "REPEAT of the last question: Auto Mode should skip it." }
  @{ say = "Okay. Here's a technical one. What is the difference between a process and a thread?"; expect = "Technical explanation should appear." }
  @{ say = "Now I've shared a coding problem on my screen. Given an array of integers and a target, return the indices of the two numbers that add up to the target. How would you solve it?"; expect = "Open https://leetcode.com/problems/two-sum and press Ctrl+Shift+U to test Screenshot solve." }
  @{ say = "I see you've been working mostly in one stack. How would you get up to speed on a new codebase quickly"; expect = "No question mark in speech, but question words + pause: Auto Mode should still answer. If not, press Ctrl+Enter." }
  @{ say = "Where do you see yourself in five years?"; expect = "Answer should appear. Try Ctrl+Enter now to force a manual answer too." }
  @{ say = "Great, that's all from my side. Do you have any questions for me?"; expect = "Closing: an answer with good questions to ask back should appear." }
)

Write-Host ""
Write-Host "Mock interview for: $Role" -ForegroundColor Cyan
Write-Host "Make sure SpeakyHelp shows a session running (click Start interview, then OK)." -ForegroundColor Cyan
Write-Host "After each question, answer out loud, then press Enter for the next one. Ctrl+C to quit." -ForegroundColor Cyan
Read-Host "Press Enter to start"

$i = 0
foreach ($step in $script) {
  $i++
  Write-Host ""
  Write-Host ("[{0}/{1}] Interviewer: {2}" -f $i, $script.Count, $step.say) -ForegroundColor Yellow
  Write-Host ("        Check: {0}" -f $step.expect) -ForegroundColor DarkGray
  $voice.Speak($step.say)
  if ($i -lt $script.Count) { Read-Host "        (answer now, then press Enter)" | Out-Null }
}

Write-Host ""
Write-Host "Done. Click Stop in SpeakyHelp, then open History to see the saved session." -ForegroundColor Green
$voice.Dispose()
