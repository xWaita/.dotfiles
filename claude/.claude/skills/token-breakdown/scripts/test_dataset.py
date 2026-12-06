from dataset import Dataset, HostInfo, Limit, Snapshot, merge
from ledger import Bucket, TokenType


def _bucket(host: str, second: int, output: int) -> Bucket:
    b = Bucket(host, second, "claude-opus-5-5", "standard", "global", priced=True, requests=1)
    b.tokens[TokenType.OUTPUT] = output
    return b


def _dataset(host: str, generated_at: int, buckets: list[Bucket], snapshots=()) -> Dataset:
    start = min((b.second for b in buckets), default=None)
    return Dataset(
        [HostInfo(host, "Max 5x", start, generated_at)], buckets, list(snapshots), None, generated_at
    )


def test_newer_report_wins_and_older_only_extends_history():
    old = _dataset("a", 1000, [_bucket("a", 60, 1), _bucket("a", 600, 2)])
    new = _dataset("a", 2000, [_bucket("a", 600, 5), _bucket("a", 900, 7)])
    merged = merge([old, new])
    assert {b.second: b.tokens[TokenType.OUTPUT] for b in merged.buckets} == {60: 1, 600: 5, 900: 7}
    assert merged.hosts == [HostInfo("a", "Max 5x", 60, 2000)]


def test_hosts_and_snapshots_union(tmp_path):
    snap = Snapshot(500.0, "a", None, Limit(50.0, 3600))
    a = _dataset("a", 1000, [_bucket("a", 60, 1)], [snap])
    b = _dataset("b", 1500, [_bucket("b", 60, 1)], [snap])
    path = tmp_path / "b.json"
    b.save(path)
    merged = merge([a, Dataset.load(path)])
    assert [h.host for h in merged.hosts] == ["a", "b"]
    assert len(merged.buckets) == 2
    assert merged.snapshots == [snap]
