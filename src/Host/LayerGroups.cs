using System.Text.Json;
namespace AzurLaneWallpaper;
public sealed class LayerGroupMember
{
    public string Kind{get;set;}="drawables";
    public string Id{get;set;}="";
}
public sealed class LayerGroup
{
    public string Id{get;set;}="";
    public string Name{get;set;}="";
    public List<LayerGroupMember> Members{get;set;}=new();
}
