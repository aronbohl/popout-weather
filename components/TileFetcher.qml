import QtQuick
import Quickshell.Io
import "../Api.js" as Api

// One radar tile download at a time, through curl (Api.download): HTTPS
// only, no redirects, size-capped, into a file. RadarPanel keeps a few.
Process {
  id: root

  // The tile being fetched; "" while idle (`running` lags behind exit).
  property string key: ""

  signal fetched(string key, bool ok)

  function fetch(nextKey, url, file, maxBytes) {
    var request = Api.download(url, file, maxBytes, 15)
    key = nextKey
    environment = request.environment
    command = request.command
    running = true
  }

  onExited: function(exitCode) {
    var done = key
    key = ""
    fetched(done, exitCode === 0)
  }
}
