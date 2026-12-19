package main

import _ "embed"

//go:embed THIRD_PARTY_NOTICES.md
var thirdPartyNotices string

func (a *App) ThirdPartyNotices() string {
	return thirdPartyNotices
}
