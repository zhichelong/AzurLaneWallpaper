using System.IO;
using System.Text.Json;
using System.Text.RegularExpressions;
namespace AzurLaneWallpaper;

public sealed class CharacterFavorite
{
    public string GroupId { get; set; } = "";
    public Dictionary<string,string> Names { get; set; } = new();
    public DateTimeOffset? CreatedAt { get; set; }
}
public sealed partial class AppRuntime
{
    private List<CharacterFavorite>? _characterFavorites;
    private List<CharacterFavorite> CharacterFavorites => _characterFavorites??=
        OnlineService.ReadObject(Path.Combine(Paths.DataDirectory,"character-favorites.json"))?["items"]?.Deserialize<List<CharacterFavorite>>(WallpaperLibrary.Json)??[];

    private readonly SemaphoreSlim _favoriteWrites=new(1);

    private async Task<bool> HandleFavoriteAsync(string command,JsonElement value)
    {
        var character=command=="character.favorite";
        if(!character&&(command!="library.note"||!value.TryGetProperty("key",out var key)||key.GetString()!="favorite"))return false;
        var request=value.TryGetProperty("request",out var token)&&token.TryGetInt64(out var number)?number:0;
        var id=string.Empty;
        await _favoriteWrites.WaitAsync();
        try
        {
            if(character)
            {
                id=value.GetProperty("groupId").GetString()??"";
                if(!Regex.IsMatch(id,@"^\d{1,12}$"))throw new InvalidDataException("角色ID尚未确认");
                var enabled=value.GetProperty("enabled").GetBoolean();
                var onlineNames=Online.Items.FirstOrDefault(i=>i.GroupId==id)?.ShipNames;
                var items=CharacterFavorites.Where(c=>c.GroupId!=id).ToList();
                await Task.Run(()=>
                {
                    if(enabled)
                    {
                        var names=onlineNames;
                        if(names is null)
                        {
                            var local=Library.Snapshot().Items.FirstOrDefault(i=>i.Metadata is{} m&&m.TryGetProperty("groupId",out var group)&&group.ToString()==id);
                            names=local?.Metadata is{} metadata&&metadata.TryGetProperty("shipNames",out var shipNames)
                                ?shipNames.Deserialize<Dictionary<string,string>>():new();
                        }
                        var previous=CharacterFavorites.FirstOrDefault(entry=>entry.GroupId==id);
                        items.Add(new(){GroupId=id,Names=names??new(),CreatedAt=previous is null?DateTimeOffset.UtcNow:previous.CreatedAt});
                    }
                    OnlineService.Write(Path.Combine(Paths.DataDirectory,"character-favorites.json"),new{items});
                });
                _characterFavorites=items;
                Settings?.PostMessage(new{type="character.favorites",items,id,request,revision=++LibraryRevision});
            }
            else
            {
                id=value.GetProperty("id").GetString()??"";
                var enabled=value.GetProperty("text").GetString()=="true";
                var saved=await Task.Run(()=>Library.SetFavorite(id,enabled));
                Settings?.PostMessage(new{type="library.favorite",id,enabled,request,
                    folders=saved.FavoriteFolderIds,saved.FavoriteAt,revision=++LibraryRevision});
            }
        }
        catch(Exception error)
        {
            Settings?.PostMessage(new{type="favorite.error",character,id,request,error=error.Message});
        }
        finally{_favoriteWrites.Release();}
        return true;
    }
}
