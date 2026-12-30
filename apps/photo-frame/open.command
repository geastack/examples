#!/bin/zsh
# Wait for the frame network, open the system browser once, then exit.
# No change to macOS service order, saved networks, DNS or login items.
set -u
wifi=$(/usr/sbin/networksetup -listallhardwareports | awk '/Hardware Port: Wi-Fi$/ {getline; print $2; exit}')
if [[ -z "$wifi" ]]; then
  echo 'No Wi-Fi interface found.'
  exit 1
fi
echo 'Join the Frame Wi-Fi shown on the frame. Waiting up to two minutes…'
deadline=$((SECONDS + 120))
while (( SECONDS < deadline )); do
  iface=$(/sbin/route -n get 192.168.4.1 2>/dev/null | awk '/interface:/ {print $2}')
  if [[ "$iface" == "$wifi" && "$(/usr/sbin/ipconfig getoption "$wifi" router 2>/dev/null)" == 192.168.4.1 ]]; then
    album=$(/usr/bin/curl --noproxy '*' --interface "$wifi" --max-time 2 --max-filesize 2048 -fsS http://192.168.4.1/album 2>/dev/null)
    if [[ "$album" == *'"network":"Frame-'* && "$album" == *'"minutes":['* ]]; then
      exec /usr/bin/open http://192.168.4.1/
    fi
  fi
  sleep 1
done
echo 'Frame did not respond. Join its Wi-Fi and open http://192.168.4.1/ manually.'
exit 1
