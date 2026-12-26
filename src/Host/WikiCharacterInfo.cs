using System.IO;
using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace AzurLaneWallpaper;

public sealed class WikiCharacterRecord
{
    public string GroupId { get; set; } = "";
    public string Name { get; set; } = "";
    public string Number { get; set; } = "";
    public string Faction { get; set; } = "";
    public string Rarity { get; set; } = "";
    public string RarityName { get; set; } = "";
    public string HullType { get; set; } = "";
    public string[] Classifications { get; set; } = [];
    public string? ReleaseDate { get; set; }
    public bool HasRetrofit { get; set; }
    public string? RetrofitDate { get; set; }
    public string RetrofitRarity { get; set; } = "";
    public string SourceUrl { get; set; } = "";
    public string RetrievedAt { get; set; } = "";
    public string Status { get; set; } = "reported_by_wiki";
}

public static class WikiCharacterParser
{
    public static string NameKey(string? value) => Regex.Replace(
        (value ?? "").Normalize(System.Text.NormalizationForm.FormKC), @"\s+", "");

    public static string? Date(string? value)
    {
        var match = Regex.Match(value ?? "", @"^(\d{4})(?:年|-|/)(\d{1,2})(?:月|-|/)(\d{1,2})日?$");
        if (!match.Success) return null;
        var text = $"{match.Groups[1].Value}-{int.Parse(match.Groups[2].Value):00}-{int.Parse(match.Groups[3].Value):00}";
        return DateOnly.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day)
            ? day.ToString("yyyy-MM-dd") : null;
    }

    public static string RarityCode(string? value) => value switch
    {
        "普通" => "N", "稀有" => "R", "精锐" => "SR",
        "超稀有" or "最高方案" => "SSR", "海上传奇" or "决战方案" => "UR",
        _ => ""
    };

    public static string Number(string? value)
    {
        var match = Regex.Match(value ?? "", @"^(Collab|Plan|META)?(\d+)$", RegexOptions.IgnoreCase);
        if (!match.Success) return "";
        var prefix = match.Groups[1].Value.ToLowerInvariant() switch
        {
            "collab" => "Collab", "plan" => "Plan", "meta" => "META", _ => ""
        };
        return "NO." + prefix + match.Groups[2].Value.PadLeft(3, '0');
    }

    private static string[] Values(JsonObject? fields, string key) =>
        fields?[key] is JsonArray array ? array.Select(v => v?.GetValue<string>() ?? "").Where(v => v.Length > 0).ToArray() : [];

    public static Dictionary<string, WikiCharacterRecord> Parse(JsonObject results,
        IEnumerable<OnlineResource> resources, string fetchedAt)
    {
        var wikiRows = results.Select(pair => (Title: pair.Key, Data: pair.Value?.AsObject()))
            .Where(row => row.Data?["printouts"] is JsonObject).ToArray();
        var names = new Dictionary<string, List<int>>(StringComparer.Ordinal);
        for (var index = 0; index < wikiRows.Length; index++)
        {
            var row = wikiRows[index];
            var fields = row.Data!["printouts"]!.AsObject();
            foreach (var alias in Values(fields, "和谐名").Append(row.Title).Select(NameKey).Distinct())
            {
                if (!names.TryGetValue(alias, out var matches)) names[alias] = matches = [];
                matches.Add(index);
            }
        }

        var records = new Dictionary<string, WikiCharacterRecord>();
        foreach (var group in resources.Where(r => !string.IsNullOrEmpty(r.GroupId)).GroupBy(r => r.GroupId!))
        {
            var candidates = group.Select(r => NameKey(r.ShipNames.GetValueOrDefault("CN")))
                .Where(name => name.Length > 0).Distinct()
                .SelectMany(name => names.GetValueOrDefault(name) ?? []).Distinct().ToArray();
            if (candidates.Length != 1) continue;
            var row = wikiRows[candidates[0]];
            var fields = row.Data!["printouts"]!.AsObject();
            string First(string key) => Values(fields, key).FirstOrDefault() ?? "";
            var number = Number(First("编号"));
            if (number.Length == 0) continue;
            var classification = Values(fields, "分组").Where(c => c is "方案" or "META" or "联动").ToList();
            if (classification.Count == 0) classification.Add("常规");
            classification.AddRange(Values(fields, "特殊分组").Where(c => c is "特殊" or "誓约" or "专属兵装" or "II型"));
            var hasRetrofit = Values(fields, "改造后稀有度").Length > 0;
            if (hasRetrofit) classification.Add("改造");
            records[group.Key] = new WikiCharacterRecord
            {
                GroupId = group.Key, Name = row.Title, Number = number, Faction = First("阵营"),
                RarityName = First("稀有度"), Rarity = RarityCode(First("稀有度")), HullType = First("类型"),
                Classifications = classification.Distinct().ToArray(), ReleaseDate = Date(First("实装日期")),
                HasRetrofit = hasRetrofit, RetrofitDate = Date(First("改造日期")),
                RetrofitRarity = RarityCode(First("改造后稀有度")),
                SourceUrl = "https://wiki.biligame.com/blhx/" + Uri.EscapeDataString(row.Title), RetrievedAt = fetchedAt
            };
        }
        return records;
    }
}

public sealed partial class OnlineService
{
    private async Task<Dictionary<string, WikiCharacterRecord>> FetchWikiCharactersAsync(string? skinId)
    {
        var results = new JsonObject();
        var offset = 0;
        var resources = skinId is null ? Items : Items.Where(i => i.SkinId == skinId).ToList();
        while (true)
        {
            WikiNotices = [new("正在读取Wiki角色资料，已获取 {count} 项…", new Dictionary<string,object>{{"count",results.Count}})];
            _changed();
            var query = "[[分类:舰娘||联动舰娘||META舰娘||方案舰娘]]" +
                "|?编号|?类型|?稀有度|?阵营|?分组|?特殊分组|?和谐名|?实装日期|?改造后稀有度|?改造后类型|?改造日期" +
                "|limit=500|offset=" + offset;
            var url = "https://wiki.biligame.com/blhx/api.php?action=ask&format=json&query=" + Uri.EscapeDataString(query);
            var response = await FetchJson(url, refresh: true);
            var page = response["query"]?["results"] as JsonObject ?? throw new InvalidDataException("Wiki角色查询没有返回结果");
            foreach (var pair in page) results[pair.Key] = pair.Value?.DeepClone();
            if (response["query-continue-offset"] is not JsonValue next || !next.TryGetValue<int>(out var continuation)) break;
            if (continuation <= offset || page.Count == 0) throw new InvalidDataException("Wiki分页偏移无效");
            offset = continuation;
        }
        var records = WikiCharacterParser.Parse(results, resources, DateTimeOffset.UtcNow.ToString("O"));
        if (records.Count == 0) throw new InvalidDataException("没有可精确对应的Wiki角色资料");
        return records;
    }
}
