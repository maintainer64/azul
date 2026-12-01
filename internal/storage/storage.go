package storage

import (
	"errors"
	"fmt"
	"net/url"
	"path/filepath"
	"time"

	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	_ "modernc.org/sqlite"
)

type Room struct {
	ID       string `gorm:"primaryKey"`
	Revision uint64
	Data     []byte `gorm:"not null"`
}

type Event struct {
	RoomID     string  `gorm:"primaryKey;uniqueIndex:command_per_room,priority:1"`
	Revision   uint64  `gorm:"primaryKey;autoIncrement:false"`
	CommandKey *string `gorm:"uniqueIndex:command_per_room,priority:2"`
	Kind       string
	Data       []byte
	CreatedAt  time.Time
}

type schemaVersion struct {
	ID uint `gorm:"primaryKey;autoIncrement:false"`
}

type Store struct{ db *gorm.DB }

func Open(path string) (*Store, error) {
	absolute, err := filepath.Abs(path)
	if err != nil {
		return nil, err
	}
	file := url.URL{Scheme: "file", Path: absolute, RawQuery: "_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=foreign_keys(1)"}
	db, err := gorm.Open(sqlite.Dialector{DriverName: "sqlite", DSN: file.String()}, &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		return nil, err
	}
	pool, err := db.DB()
	if err != nil {
		return nil, err
	}
	pool.SetMaxOpenConns(1)
	if err = migrate(db); err != nil {
		pool.Close()
		return nil, err
	}
	return &Store{db: db}, nil
}

func migrate(db *gorm.DB) error {
	return db.Transaction(func(tx *gorm.DB) error {
		if !tx.Migrator().HasTable(&schemaVersion{}) {
			if err := tx.Migrator().CreateTable(&schemaVersion{}); err != nil {
				return err
			}
		}
		var versions []schemaVersion
		if err := tx.Order("id DESC").Limit(1).Find(&versions).Error; err != nil {
			return err
		}
		if len(versions) > 0 {
			if versions[0].ID != 1 {
				return fmt.Errorf("unsupported SQLite schema version %d", versions[0].ID)
			}
			return nil
		}
		if err := tx.Migrator().CreateTable(&Room{}, &Event{}); err != nil {
			return err
		}
		return tx.Create(&schemaVersion{ID: 1}).Error
	})
}

func (s *Store) Close() error {
	pool, err := s.db.DB()
	if err != nil {
		return err
	}
	return pool.Close()
}

func (s *Store) Load() ([]Room, error) {
	var records []Room
	err := s.db.Find(&records).Error
	return records, err
}

func (s *Store) Create(room Room) error { return s.db.Create(&room).Error }

func (s *Store) HasCommand(room, key string) (bool, error) {
	var count int64
	err := s.db.Model(&Event{}).Where("room_id = ? AND command_key = ?", room, key).Count(&count).Error
	return count != 0, err
}

func (s *Store) Save(room Room, event Event) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		update := tx.Model(&Room{}).Where("id = ? AND revision = ?", room.ID, room.Revision-1).
			Updates(map[string]any{"revision": room.Revision, "data": room.Data})
		if update.Error != nil {
			return update.Error
		}
		if update.RowsAffected != 1 {
			return errors.New("room revision changed on disk")
		}
		return tx.Create(&event).Error
	})
}
