//go:build !embedweb

package web

import (
	"io/fs"
	"os"
)

func Assets() fs.FS { return os.DirFS("web/dist") }
