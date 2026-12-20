cask "kairos-pomodoro" do
  version "1.8.0"
  sha256 "a020aacd988fa8f49465e096e05d0d956c45c39d897e0ab2a024fb894f954271"

  url "https://github.com/shakibdshy/Kairos-Pomodoro/releases/download/v#{version}/Kairos-Pomodoro_#{version}_aarch64.dmg"
  name "Kairos-Pomodoro"
  desc "Local-first Pomodoro timer, task manager, and focus tracker"
  homepage "https://github.com/shakibdshy/Kairos-Pomodoro"

  livecheck do
    url :url
    strategy :github_latest
  end

  auto_updates true
  depends_on arch: :arm64
  depends_on :macos

  app "Kairos-Pomodoro.app"

  zap trash: [
    "~/Library/Application Support/com.kairos.pomodoro.app",
    "~/Library/Caches/com.kairos.pomodoro.app",
    "~/Library/Preferences/com.kairos.pomodoro.app.plist",
    "~/Library/Saved Application State/com.kairos.pomodoro.app.savedState",
  ]
end
