using System.ComponentModel.DataAnnotations;

namespace CounterQuote.Api.Models;

public class Job
{
    public int Id { get; set; }

    [Required]
    public string CustomerName { get; set; } = "";

    // The API no longer rejects empty strings implicitly (see Program.cs); a job may have no material yet, but not a null one.
    [Required(AllowEmptyStrings = true)]
    public string Material { get; set; } = "";

    public DateTime CreatedDate { get; set; }
}
