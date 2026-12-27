# A single ASCII mailbox that can also be stored literally in a Compose env file.
valid_owner() {
  local LC_ALL=C address=$1 mailbox=${1%%@*}
  local atom='[A-Za-z0-9_+%-]+' label='[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?'
  local pattern="^${atom}([.]${atom})*@${label}([.]${label})+$"
  [[ ${#address} -le 254 && ${#mailbox} -le 64 && $address =~ $pattern ]]
}

choose_owner() {
  local saved=$1
  owner=${TEMPO_OWNER_EMAIL-$saved}
  if [[ -z $owner && -z $saved && -t 0 ]]; then
    read -r -p "Owner email: " owner || owner=''
  fi
  valid_owner "$owner" || { echo "Approval is closed. Set TEMPO_OWNER_EMAIL to one valid email address and try again." >&2; return 1; }
  [[ -z $saved || $owner == "$saved" ]] || { echo "This installation already has an owner address. Unset TEMPO_OWNER_EMAIL to keep it." >&2; return 1; }
  export TEMPO_OWNER_EMAIL="$owner"
}
