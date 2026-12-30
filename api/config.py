"""Server settings. Do not write environment variables or capabilities to application logs."""

import os
import secrets
from pathlib import Path
from tempfile import NamedTemporaryFile

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="OA_")
    data_dir: Path = ROOT / "var"
    web_dir: Path = ROOT / "web" / "dist"
    database_url: SecretStr | None = None
    secret: SecretStr | None = None
    allowed_hosts: str = "127.0.0.1,localhost,[::1],testserver"
    max_rooms: int = Field(default=250, ge=1)
    max_stored_bytes: int = Field(default=512 * 1024 * 1024, ge=1)
    creates_per_minute: int = Field(default=30, ge=1)
    cleanup_interval_seconds: float = Field(default=45, ge=0.1, le=3600)

    def database(self) -> str:
        if self.database_url:
            db = self.database_url.get_secret_value()
            if db.startswith("postgresql://"):
                return db.replace("postgresql://", "postgresql+psycopg://", 1)
            if not db.startswith(("sqlite:///", "postgresql+psycopg://")):
                raise ValueError("Use a PostgreSQL or file-backed SQLite URL.")
            return db
        return "sqlite:///" + str(self.data_dir.resolve() / "relay.db")

    def initialize_secret(self) -> bytes:
        self.data_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
        if self.secret:
            value = self.secret.get_secret_value().encode()
        else:
            key_path = self.data_dir / "service.key"
            if not key_path.exists():
                # Publish a fully written file, even if two processes start concurrently.
                with NamedTemporaryFile(dir=self.data_dir) as f:
                    f.write(secrets.token_bytes(32))
                    f.flush()
                    os.fsync(f.fileno())
                    try:
                        os.link(f.name, key_path)
                    except FileExistsError:
                        pass
            if key_path.is_symlink() or key_path.stat().st_mode & 0o077:
                raise ValueError("Protect service.key with file mode 0600.")
            value = key_path.read_bytes()
        if len(value) < 32:
            raise ValueError("Use a private service secret with at least 32 random bytes.")
        return value
