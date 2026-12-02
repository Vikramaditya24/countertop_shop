using CounterQuote.Api.Domain;
using Microsoft.AspNetCore.Mvc;

namespace CounterQuote.Api.Controllers;

/// <summary>
/// Shared error shapes. Validation failures use ASP.NET's ValidationProblemDetails (an `errors`
/// object keyed by field), which is what the frontend's api.ts already reads. Results are built
/// directly rather than through ControllerBase.Problem so controllers can be unit-tested without a host.
/// </summary>
public abstract class ApiControllerBase : ControllerBase
{
    protected static ObjectResult Invalid(IDictionary<string, List<string>> errors) =>
        new(new ValidationProblemDetails(errors.ToDictionary(e => e.Key, e => e.Value.ToArray()))
        {
            Status = StatusCodes.Status400BadRequest,
            Title = "One or more validation errors occurred.",
        })
        { StatusCode = StatusCodes.Status400BadRequest };

    protected static ObjectResult Invalid(DesignCheck check) => Invalid(check.Errors);

    protected static ObjectResult Invalid(string field, string message) =>
        Invalid(new Dictionary<string, List<string>> { [field] = [message] });

    protected static ObjectResult Failure(int status, string title, string detail) =>
        new(new ProblemDetails { Status = status, Title = title, Detail = detail }) { StatusCode = status };

    protected static ObjectResult ConflictProblem(string detail) =>
        Failure(StatusCodes.Status409Conflict, "Conflict", detail);
}
